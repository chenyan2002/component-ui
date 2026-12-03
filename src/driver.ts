import * as WIT from './wit';
import { AnswerSource, TRAP } from './answering';
import { CallEntry, CallLog } from './call-log';
import { callTypes } from './call-record';
import { allCallables, Callable, ExportCallables, exportCallables, heldResources, interfaceCallables } from './callables';
import { call, drop, ExportsContext } from './calls';
import { ComponentInstance, Stopped } from './component-instance';
import { draftErrors, Giver, INVALID, parseDraft } from './draft';
import { errorText } from './log';
import { LoadedComponent, loadComponent } from './loader';
import { Platform } from './platform';
import { ResourceRegistry, undroppable } from './resources';
import { parseWave } from './wave';

export type { Stopped };

// Runs a component without the UI, for frontends like the CLI: calls written as the console shows
// them, logged in `log`, and answers to the mocked imports from an `AnswerSource`.

function byCallee(callables: Callable[]): Map<string, Callable> {
  return new Map(callables.map((callable) => [callable.callee, callable]));
}

// Splits a call into what is called and its arguments, e.g. `new x` and `1, 2` for `new x(1, 2)`.
function splitCall(text: string): [string, string] {
  const open = text.indexOf('(');
  if (open < 0 || !text.trimEnd().endsWith(')')) {
    throw new Error(`Expected a call like f(1, 2), got ${text}`);
  }
  return [text.slice(0, open).trim(), text.trimEnd().slice(open + 1, -1)];
}

// A call's result isn't the one expected of it, e.g. by an answers file's `> call = result` line.
export class ResultDiffers extends Error {}

// How a driver's instance is answered: `importCode` implements imports in JavaScript, by package
// as jco names them, and `answers` answers the others; `print` takes the guest's output, which
// goes to the log by default.
export interface DriverOptions {
  answers: AnswerSource;
  importCode?: Record<string, string>;
  print?: (stream: 'stdout' | 'stderr', text: string) => void;
  // Reports an error a call failed with, e.g. a trap's stack; by default nowhere, as the log has
  // its frames.
  report?: (err: unknown) => void;
}

export class Driver {
  private instance!: ComponentInstance;
  private readonly exports: ExportCallables;
  // The functions of the exports and of the resources they use, by callee; and of the imports.
  private readonly callables: Map<string, Callable>;
  private readonly imports: Map<string, Callable>;
  private stopped?: (stopped: Stopped) => void;

  // `log` is where the calls, the imports the guest made during them, and its output go, in order.
  private constructor(public readonly component: LoadedComponent, public readonly log: CallLog) {
    this.exports = exportCallables(component.interfaces);
    this.callables = byCallee(allCallables(this.exports.interfaces, this.exports.hostResources));
    this.imports = byCallee(allCallables(component.imports.map(interfaceCallables)));
  }

  // The type of what an import returns, by callee as the log shows it, e.g. `imports/y.get-a`: a
  // constructor's new resource, or the function's result, if it has one.
  public importType(callee: string): WIT.Type | undefined {
    const callable = this.imports.get(callee);
    if (callable?.target.type === 'constructor') {
      return WIT.ownedOf(callable.target.resource);
    }
    return callable?.func.ret;
  }

  // Loads and instantiates a component, with a log of its own. `importCode` implements imports in
  // JavaScript, by package as jco names them, e.g. `docs:adder/add`; the others are mocked,
  // answered by `answers`, including WASI's without `wasiShim`.
  public static async start(
    platform: Platform, bytes: Uint8Array, answers: AnswerSource, importCode: Record<string, string>, wasiShim: boolean,
  ): Promise<Driver> {
    return Driver.create(platform, await loadComponent(platform, bytes, wasiShim), new CallLog(), { answers, importCode });
  }

  // Instantiates a loaded component, logging in `log`, e.g. the UI's console's.
  public static async create(platform: Platform, component: LoadedComponent, log: CallLog, options: DriverOptions): Promise<Driver> {
    const driver = new Driver(component, log);
    // The guest can't wait while it is instantiated: an import left without an answer traps it.
    let stop: Stopped | undefined;
    driver.stopped = (stopped) => (stop ??= stopped);
    try {
      driver.instance = await ComponentInstance.create(platform, component, log, {
        ...options,
        stopped: (stopped) => driver.stopped?.(stopped),
        report: options.report ?? (() => {}),
      });
    } catch (err) {
      throw stop ? new Error(`${stop.reason}, which the guest called while it was instantiated`) : err;
    } finally {
      driver.stopped = undefined;
    }
    return driver;
  }

  public get registry(): ResourceRegistry {
    return this.instance.registry;
  }

  // What the UI's forms call the exports with.
  public get ctx(): ExportsContext {
    return this.instance.ctx;
  }

  // The last call that failed other than by returning an `err`, e.g. by trapping.
  public lastFailure(): CallEntry | undefined {
    return [...this.log.entries].reverse().find((e): e is CallEntry => e.kind === 'call' && e.record !== undefined && e.failed === true);
  }

  // Runs a call written as the console shows it, e.g. `exports/x.get-a(#borrow-x-1)`, until what
  // it did is all in the log. Returns what stopped it, if an import's answer did; then the guest
  // stays suspended in the call. With `expected`, its result in WAVE or `!trap`, throws
  // `ResultDiffers` if the call's isn't that, labels included. With `waitForAnswers`, as the UI
  // runs, an import without an answer doesn't stop the call, which waits for the user's.
  public async run(text: string, expected?: string, waitForAnswers = false): Promise<Stopped | undefined> {
    // Drops an instance, e.g. `drop #x-1`, as the UI's resource table does: only one the UI holds,
    // not one that moved into a call, say, which the log shows already.
    const dropped = /^drop #(\S+)$/.exec(text.trim());
    if (dropped) {
      const instance = this.registry.instance(dropped[1]);
      if (!instance) {
        throw new Error(`No instance #${dropped[1]}`);
      }
      const reason = undroppable(instance);
      if (reason) {
        throw new Error(`No instance #${instance.id} to drop: ${reason}`);
      }
      // The guest can't wait in a destructor: an import left without an answer traps it.
      let stop: Stopped | undefined;
      this.stopped = (stopped) => (stop ??= stopped);
      let failed: boolean;
      try {
        failed = drop(this.ctx, dropped[1]);
      } finally {
        this.stopped = undefined;
      }
      if (!stop && expected !== undefined && failed !== (expected === TRAP)) {
        throw new ResultDiffers(failed ? `it failed, rather than drop ${dropped[1]}` : 'it dropped the instance, rather than fail');
      }
      return stop;
    }
    const [callee, argText] = splitCall(text);
    const { target, key, func } = this.resolve(callee);
    const args = this.parseArgs(func, target.type === 'func' ? undefined : target.resource, argText);
    const nextStop = () => new Promise<Stopped>((resolve) => (this.stopped = resolve));
    let stopped = nextStop();
    let differs: string | undefined;
    const done = call(this.ctx, target, key, func, args, expected).then((why) => {
      differs = why;
      return this.instance.settled();
    }).then(() => undefined);
    let stop: Stopped | undefined;
    try {
      stop = await Promise.race([done, stopped]);
      while (stop?.unanswered && waitForAnswers) {
        stopped = nextStop();
        stop = await Promise.race([done, stopped]);
      }
    } finally {
      this.stopped = undefined;
    }
    if (!stop && differs !== undefined) {
      throw new ResultDiffers(differs);
    }
    return stop;
  }

  private resolve(callee: string): Callable {
    const found = this.callables.get(callee);
    if (found) {
      return found;
    }
    // Methods of the host resources the exports don't use, but whose instances the UI holds.
    const runtime = byCallee(allCallables([], heldResources(this.registry, this.exports)));
    const method = runtime.get(callee);
    if (method) {
      return method;
    }
    const name = callee.slice(callee.lastIndexOf('.') + 1);
    const similar = [...this.callables.keys(), ...runtime.keys()].filter((c) => c.endsWith(`.${name}`) || c === name || c.endsWith(` ${name}`));
    throw new Error(`No export ${callee}${similar.length > 0 ? `; did you mean ${similar.join(', ')}?` : ''}`);
  }

  // The arguments, as written, of a call to `func`, a method of `resource` if given.
  private parseArgs(func: WIT.FuncClass, resource: WIT.ResourceClass | undefined, text: string): any[] {
    const types = callTypes(func, resource);
    if (types.length === 0) {
      if (text.trim() !== '') {
        throw new Error('The function takes no arguments');
      }
      return [];
    }
    const tuple = WIT.Tuple(types);
    let value: any = INVALID;
    let errors: string[];
    try {
      const draft = parseWave(tuple, `(${text})`);
      value = parseDraft(tuple, draft, this.registry, this.ctx.mocks, 'ui');
      errors = draftErrors(draft);
    } catch (err) {
      errors = [errorText(err)];
    }
    if (value === INVALID) {
      throw new Error(['Invalid arguments: ' + errors.join('; '), ...this.instancesFor(types, 'ui')].join('; '));
    }
    return value;
  }

  // The instances that could be passed as handles in values of the types, one line per resource,
  // e.g. `instances of x: #x-1 (from new exports/x(5))`; none for a resource with none to choose.
  public instancesFor(types: WIT.Type[], giver: Giver): string[] {
    return this.instance.instancesFor(types, giver);
  }
}
