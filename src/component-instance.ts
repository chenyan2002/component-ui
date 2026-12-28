import * as WIT from './wit';
import { Answer, AnswerSource, answerPrompt, listInstances, promptContext, RESTART, TRAP } from './answering';
import { CallLog } from './call-log';
import { CallRecord } from './call-record';
import { CallActivity, ExportsContext } from './calls';
import { Constructed, ImportDialogs } from './dialog';
import { Giver, instanceChoices } from './draft';
import { HostCode, ImportObserver, Replayed } from './import-observer';
import { errorText, ImportLog, ImportPrompt } from './log';
import { instantiate, LoadedComponent } from './loader';
import { AbiStore, type TraceCheck } from './abi-instrument';
import { Platform } from './platform';
import { resourcesOf, ResourceRegistry, thrownType } from './resources';
import { canonicalWave, formatValue, labelsOf, parseWave, parseWaveValue } from './wave';

// An instance of a component, as the UI and the CLI run it: its resource instances, the host's
// side of its imports, and the log of what it does. The mocked imports are answered from an
// `AnswerSource`; without an answer, they wait, for the user in the UI, while the CLI stops.

// Why a mocked import was left waiting, at the import `record`: the source had no answer, or
// one that failed, e.g. for another import; or why the guest's drop, which has no `func`,
// differs from the source's.
export interface Stopped {
  record: CallRecord;
  func?: WIT.FuncClass;
  unanswered: boolean;
  reason: string;
}

interface InstanceOptions {
  check?: TraceCheck;
  // Implements imports in JavaScript, by package as jco names them, e.g. `docs:adder/add`; the
  // others are mocked, answered by `answers`, including WASI's without the shim.
  importCode?: Record<string, string>;
  answers: AnswerSource;
  // An import was left waiting, without an answer or with one that failed.
  stopped?: (stopped: Stopped) => void;
  // Where the component's output goes; the log by default.
  print?: (stream: 'stdout' | 'stderr', text: string) => void;
  // Reports an error a call failed with, e.g. a trap's stack; the browser's console by default.
  report?: (err: unknown) => void;
}

export class ComponentInstance {
  // Each component instance has its own resource instances, including those its imports hand
  // out while it instantiates.
  public readonly registry: ResourceRegistry;
  // What the exports are called with: the instance's exports, and how calls are logged.
  public ctx!: ExportsContext;
  private readonly host: ImportObserver;
  private readonly dialogs: ImportDialogs;
  // The recorded answers with handles that the shim's own objects stand for, e.g.
  // `#output-stream-1`, to check the guest got them once the imports return.
  private readonly recorded = new Map<CallRecord, { answer: Answer; type: WIT.Type; func: WIT.FuncClass }>();

  // Starts the log's part of the instance, which tells an answer's new mocks, and where instances
  // came from.
  private constructor(public readonly component: LoadedComponent, public readonly log: CallLog, private readonly options: InstanceOptions, abi: AbiStore) {
    this.registry = abi.registry;
    log.begin();
    this.host = new ImportObserver(abi, component.imports);
    this.registry.onInstance = (instance) => {
      // What the guest does with a host object is observed.
      if (instance.host) {
        this.host.hook(instance);
      }
      log.instance(instance);
    };
    this.host.log = (record) => this.logImport(record);
    this.host.replay = (record, func, code, type) => this.replay(record, func, code, type);
    this.dialogs = new ImportDialogs(this.registry, this.host, (record) => this.logImport(record));
    this.dialogs.constructs = (record, func, resource) => this.constructs(record, func, resource);
    this.dialogs.unanswered = (record, func) => this.unanswered(record, func);
    this.host.dropped = (record) => this.dropped(record);
  }

  public static async create(platform: Platform, component: LoadedComponent, log: CallLog, options: InstanceOptions): Promise<ComponentInstance> {
    const abi = await AbiStore.create(component.sites, component.imports, options.check);
    const instance = new ComponentInstance(component, log, options, abi);
    const { registry, host, dialogs } = instance;
    const print = options.print ?? ((stream, text) => log.print(stream, text));
    const exports = await instantiate(platform, component, options.importCode ?? {}, {
      stdout: (text) => print('stdout', text),
      stderr: (text) => print('stderr', text),
    }, {
      complete: (pkg, mod, wasi) => dialogs.complete(pkg, mod, wasi),
      wrap: (pkg, mod, wasi) => host.wrap(pkg, mod, wasi),
    }, abi);
    instance.ctx = {
      exports, abi, log: (record) => log.logCall(record), registry, host, activity: new CallActivity(), mocks: dialogs, report: options.report,
    };
    return instance;
  }

  // Once what the calls so far did is all in the log, e.g. the HTTP response a handler set,
  // which the host reads after the call that set it returned.
  public settled(): Promise<void> {
    return this.dialogs.settled();
  }

  // The instances that could be passed as handles in values of the types, as the UI's instance
  // picker offers them, one line per resource, e.g. `instances of x: #x-1 (from new
  // exports/x(5))`; none for a resource with none to choose.
  public instancesFor(types: WIT.Type[], giver: Giver): string[] {
    return resourcesOf(types).flatMap((resource) => {
      const choices = instanceChoices(resource, this.registry, giver);
      return choices.length === 0 ? [] : [listInstances(this.registry, resource, choices, this.dialogs.canMock(resource))];
    });
  }

  // Stops the run at `record`, as it differs from the source.
  private stop(record: CallRecord, func: WIT.FuncClass | undefined, reason: string) {
    this.options.stopped?.({ record, func, unanswered: false, reason });
  }

  // Where the run differs from an answer the source gave: whether the source goes on without its
  // answers, e.g. a live script, which the import is then answered as without one.
  private goesOn(reason: string): boolean {
    return this.options.answers.diverged?.(reason) ?? false;
  }

  // What the happy path knows of the mocks it can make: any resource.
  private readonly context = { canMock: () => true, fresh: (r: WIT.ResourceClass) => this.registry.fresh(r) };

  // Logs an import the guest called, under the pending call it happened in. A mocked one gets
  // its answer from the source.
  private logImport(record: CallRecord): ImportLog {
    if (this.host.currentSubtask && record.callKind !== 'drop') record.traceId = this.host.currentSubtask;
    const entry = this.log.logImport(record);
    return {
      ...entry,
      result: (text) => {
        entry.result(text);
        this.checkRecorded(record, text);
      },
      prompt: (prompt) => {
        entry.prompt(prompt);
        // Right away, so that the import returns the answer, also to a guest that can't wait.
        this.answer(record, prompt);
      },
    };
  }

  // Leaves the guest waiting if the shim's value differs from the one recorded, e.g. its stream
  // isn't the `#output-stream-1` the answer says.
  private checkRecorded(record: CallRecord, result: string) {
    const expected = this.recorded.get(record);
    if (!expected) {
      return;
    }
    this.recorded.delete(record);
    const { answer, type } = expected;
    const value = answer.value!;
    let same: boolean;
    try {
      same = canonicalWave(type, value) === canonicalWave(type, result);
    } catch {
      same = value === result;
    }
    const reason = `${answer.source}: the guest got ${result}, not ${value}. ${RESTART}.`;
    if (!same && !this.goesOn(reason)) {
      this.stop(record, expected.func, reason);
    }
  }

  // Replays a call the host's own code answers from the answer recorded of it, if the source has
  // one. The user's JavaScript, which runs again, answers it, but its new objects take the
  // labels the answer says. For the WASI shim, the guest gets the recorded value, or for a value
  // with handles, the shim's own objects, which Γ binds to the labels the answer says, e.g.
  // `#output-stream-1`. Where the run differs, it stops, and the guest waits. `type` is what the
  // answer is of, if not the function's result, e.g. a constructor's resource.
  private replay(record: CallRecord, func: WIT.FuncClass, code: HostCode, type = func.ret): Replayed | undefined {
    const stop = (reason: string): Replayed => {
      this.stop(record, func, reason);
      return 'stop';
    };
    let answer: Answer | undefined;
    try {
      answer = this.options.answers.recorded?.(record, func);
    } catch (err) {
      return stop(errorText(err));
    }
    if (!answer) {
      return undefined;
    }
    if (answer.hole) {
      // Going on, the host's code answers, as without a recording.
      const reason = `${answer.source}: ${code === 'wasi' ? 'the WASI shim' : 'your JavaScript'} answers ${record.callee}, which can't wait for an answer; give the line its value`;
      return this.goesOn(reason) ? undefined : stop(reason);
    }
    if (answer.none || type === undefined) {
      // The code ran for what it does; the call returns nothing.
      return { by: answer };
    }
    if (code === 'javascript') {
      return { by: answer, labels: answer.value === undefined ? [] : labelsOf(answer.value) };
    }
    if (answer.value === undefined) {
      return { by: answer, returns: () => { throw new WebAssembly.RuntimeError(`Trapped at ${record.label}`); } };
    }
    // A value with handles, e.g. `ok(#output-stream-1)`, takes the shim's own objects; others,
    // e.g. the `ok(4096)` of a `result` whose `err` could hold one, are given as recorded.
    const labels = labelsOf(answer.value);
    if (labels.length > 0) {
      this.recorded.set(record, { answer, type, func });
      return { by: answer, labels };
    }
    const parsed = parseWaveValue(type, answer.value, this.registry, this.dialogs, 'host');
    if (!parsed.ok) {
      const reason = `${answer.source}: ${answer.value} is no ${type.name}: ${parsed.errors.join('; ')}`;
      // Going on, the host's code answers, as without a recording.
      return this.goesOn(reason) ? undefined : stop(reason);
    }
    const { value } = parsed;
    // jco returns the `ok` payload of a `result` and throws the `err` payload.
    if (thrownType(func) === undefined) {
      return { by: answer, returns: () => value };
    }
    return {
      by: answer,
      returns: () => {
        if (value.tag === 'err') {
          throw Object.assign(new Error(formatValue(this.registry, type, value)), { payload: value.val });
        }
        return value.val;
      },
    };
  }

  // Answers the guest constructing a mock, which can't wait: the label the new mock takes, from
  // the source's answer, e.g. `new imports/y(10) = #y-2`, or a fresh one. Where the source can't
  // answer, e.g. as the file has another call there, the run stops, and the guest traps.
  private constructs(record: CallRecord, func: WIT.FuncClass, resource: WIT.ResourceClass): Constructed {
    const stop = (reason: string): Constructed => {
      this.stop(record, func, reason);
      return { stop: reason };
    };
    let answer: Answer | undefined;
    try {
      answer = this.options.answers.answer(record, func, this.context, WIT.ownedOf(resource));
    } catch (err) {
      return stop(errorText(err));
    }
    if (!answer) {
      return { label: this.registry.fresh(resource) };
    }
    const example = `e.g. #${resource.witName}-1`;
    // Going on, the new mock takes a fresh label, as without an answer.
    const differs = (reason: string): Constructed => (this.goesOn(reason) ? { label: this.registry.fresh(resource) } : stop(reason));
    if (answer.hole) {
      return differs(`${answer.source}: the guest can't wait in a constructor; give the new mock's label, ${example}`);
    }
    if (answer.value === undefined) {
      return { trap: answer };
    }
    const label = /^#([a-zA-Z0-9-]+)$/.exec(answer.value.trim())?.[1];
    if (!label) {
      return differs(`${answer.source}: ${answer.value} is no new ${resource.witName}; a constructor's answer is the new mock's label, ${example}`);
    }
    try {
      this.registry.checkFree(label);
    } catch (err) {
      return differs(`${answer.source}: ${errorText(err)}`);
    }
    // The happy path's answer is the only one there is, so it isn't marked as a default.
    return { label, by: answer.source === 'default' ? undefined : answer };
  }

  // Checks a mocked call of a function without a result against the source, e.g. the answers
  // file's line for it: the answer, if any, or `stop` where the run differs.
  private unanswered(record: CallRecord, func: WIT.FuncClass): Answer | 'stop' | undefined {
    const stop = (reason: string) => {
      this.stop(record, func, reason);
      return 'stop' as const;
    };
    let answer: Answer | undefined;
    try {
      answer = this.options.answers.answer(record, func, this.context);
    } catch (err) {
      return stop(errorText(err));
    }
    if (answer?.hole) {
      // Going on, it returns nothing, as it needs no answer.
      const reason = `${answer.source}: ${record.callee} returns nothing; write the line without = ?`;
      return this.goesOn(reason) ? undefined : stop(reason);
    }
    return answer;
  }

  // Checks the guest's drop of a host object against the source, e.g. the answers file's
  // `drop #y-3`: the line, if any. Where the run differs, it stops, and the guest traps, as it
  // can't wait in a drop.
  private dropped(record: CallRecord): Answer | undefined {
    try {
      return this.options.answers.dropped?.(record);
    } catch (err) {
      this.stop(record, undefined, errorText(err));
      throw new WebAssembly.RuntimeError(errorText(err));
    }
  }

  // Answers a mocked import, or leaves the guest waiting.
  private answer(record: CallRecord, prompt: ImportPrompt) {
    const stop = (unanswered: boolean, reason: string) => this.options.stopped?.({ record, func: prompt.func, unanswered, reason });
    let answer: Answer | undefined;
    try {
      answer = this.options.answers.answer(record, prompt.func, promptContext(prompt));
    } catch (err) {
      stop(false, errorText(err));
      return;
    }
    if (!answer) {
      stop(true, `No answer for ${record.label}`);
      return;
    }
    if (answer.hole) {
      // The form starts from the answer the line had, if it says, e.g. `= ?  // was 10`.
      const was = /(?:^|; )was (.*)$/.exec(answer.comment ?? '')?.[1];
      prompt.was = was;
      if (was !== undefined && was !== TRAP) {
        try {
          prompt.draft = parseWave(prompt.type, was);
        } catch {
          // A form to fill in from the start.
        }
      }
      stop(true, `${answer.source} is still to be answered`);
      return;
    }
    const failed = answerPrompt(prompt, answer);
    if (!failed) {
      return;
    }
    const reason = [failed, ...this.instancesFor([prompt.type], 'host')].join('; ');
    if (answer.source !== 'default' && this.goesOn(reason)) {
      // Answered again, as past the source's answers.
      this.answer(record, prompt);
    } else {
      stop(false, reason);
    }
  }
}
