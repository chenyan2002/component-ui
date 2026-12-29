import * as WIT from './wit';
import { Answer, AnswerSource, answerPrompt, listInstances, promptContext } from './answering';
import { CallLog } from './call-log';
import { CallRecord } from './call-record';
import { CallActivity, ExportsContext } from './calls';
import { Constructed, ImportDialogs } from './dialog';
import { Giver, instanceChoices } from './draft';
import { ImportObserver } from './import-observer';
import { errorText, ImportLog, ImportPrompt } from './log';
import { instantiate, LoadedComponent } from './loader';
import { AbiStore, type TraceCheck } from './abi-instrument';
import { Platform } from './platform';
import { resourcesOf, ResourceRegistry } from './resources';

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
    this.dialogs = new ImportDialogs(this.registry, this.host, (record) => this.logImport(record));
    this.dialogs.constructs = (record, func, resource) => this.constructs(record, func, resource);
    this.dialogs.unanswered = (record, func) => this.unanswered(record, func);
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

  // What the happy path knows of the mocks it can make: any resource.
  private readonly context = { canMock: () => true, fresh: (r: WIT.ResourceClass) => this.registry.fresh(r) };

  // Logs an import the guest called, under the pending call it happened in. A mocked one gets
  // its answer from the source.
  private logImport(record: CallRecord): ImportLog {
    if (record.callKind === 'drop' && record.self) this.options.answers.dropped?.(record.self);
    if (this.host.currentSubtask && record.callKind !== 'drop') record.traceId = this.host.currentSubtask.label;
    const entry = this.log.logImport(record);
    return {
      ...entry,
      prompt: (prompt) => {
        entry.prompt(prompt);
        // Right away, so that the import returns the answer, also to a guest that can't wait.
        this.answer(record, prompt);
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
    if (answer.value === undefined) {
      return { trap: answer };
    }
    const label = /^#([a-zA-Z0-9-]+)$/.exec(answer.value.trim())?.[1];
    if (!label) {
      return stop(`${answer.source}: ${answer.value} is no new ${resource.witName}; a constructor's answer is the new mock's label, ${example}`);
    }
    try {
      this.registry.checkFree(label);
    } catch (err) {
      return stop(`${answer.source}: ${errorText(err)}`);
    }
    // The happy path's answer is the only one there is, so it isn't marked as a default.
    return { label, by: answer.source === 'default' ? undefined : answer };
  }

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
    return answer;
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
    if (answer.ready) {
      const recorded = answer;
      void answer.ready.then(() => {
        const failed = answerPrompt(prompt, recorded);
        if (failed) stop(false, failed);
      }).catch(err => stop(false, errorText(err)));
      return;
    }
    const failed = answerPrompt(prompt, answer);
    if (!failed) {
      return;
    }
    const reason = [failed, ...this.instancesFor([prompt.type], 'host')].join('; ');
    stop(false, reason);
  }
}
