import { type Answer, type AnswerSource } from './answering';
import { trace } from './bindgen';
import { CallLog } from './call-log';
import type { CallRecord } from './call-record';
import { Driver, ResultDiffers, type Stopped } from './driver';
import { withWasiShim, type LoadedComponent } from './loader';
import { errorText } from './log';
import type { MockEnd } from './mock-ends';
import type { Platform } from './platform';
import { isEndDrop, timeline, type Point } from './trace-model';
import { labelsOf, parseWaveValue } from './wave';
import { Vec } from './wit';

function replayError(point: Point, err: unknown) {
  const message = errorText(err);
  // The session may have advanced past the action the scheduler is awaiting.
  return new Error(/^L\d+[: ]/.test(message) ? message : `L${point.sourceLine} (${point.tag}): ${message}`);
}

// Replay the recorded host against a fresh instance. The Rust cursor checks
// observations, including automatic completions, before accepting them.
export async function replayTrace(platform: Platform, component: LoadedComponent, text: string, log = new CallLog()) {
  const replay = new TraceReplay(text);
  const driver = await replay.create(platform, component, log);
  try {
    await replay.run(driver);
    return driver.abi.session.snapshot();
  } finally {
    driver.abi.dispose();
  }
}

// A strict replay checks the complete run. Continuing accepts an unfinished
// prefix, including an export stopped at a prompt or a blocked host copy.
export interface ReplayInput {
  text: string;
  prefix: boolean;
}

export interface ReplayFallback {
  target: string;
  action?: 'Read' | 'Write';
}

function handles(args: string[]): string[] {
  return args.flatMap(labelsOf).map(id => id.replace(/^borrow-/, ''));
}

// A resource's methods share one order, even across borrows and moves.
// Calls without handles have no receiver, so match them by method in FIFO order.
class RecordedCalls {
  private readonly methods = new Map<string, Point[]>();
  private readonly objects = new Map<string, Point[]>();
  private readonly exports = new Set<string>();
  private readonly returned = new Set<string>();
  private readonly renamed = new Map<string, string>();

  add(point: Point, body: any) {
    if (point.tag === 'Export') for (const id of handles(body.args)) this.exports.add(id);
    const ret = body?.ret ?? body?.event?.Subtask?.ret ?? body?.result?.Returned?.ret;
    if (ret) for (const id of handles([ret])) this.returned.add(id);
    if (point.tag !== 'Call' && point.tag !== 'GuestDrop') return;
    const ids = handles(point.tag === 'Call' ? body.args : [body]);
    const queues = ids.length ? this.objects : this.methods;
    for (const key of new Set(ids.length ? ids : [body.method])) {
      const queue = queues.get(key) ?? [];
      queue.push(point);
      queues.set(key, queue);
    }
  }

  drop(label: string) {
    const id = label.slice(1);
    const key = this.renamed.get(id) ?? id;
    const queue = this.objects.get(key);
    if (queue?.[0]?.tag === 'GuestDrop') queue.shift();
    else this.objects.set(key, []);
    this.renamed.delete(id);
  }

  take(record: CallRecord, aligned?: Point) {
    const actual = handles(record.args);
    if (!actual.length) return this.methods.get(record.callee)?.shift();
    // Editing a label at an export leaves the old spelling in its imports.
    // Only infer that rename while aligned, never between two known objects.
    if (aligned?.tag === 'Call') {
      const old = handles(JSON.parse(aligned.raw).Call.args);
      if (old.length === actual.length) actual.forEach((id, i) => {
        if (this.exports.has(id) && !this.exports.has(old[i]) && !this.returned.has(old[i]) && !this.objects.has(id) &&
            !this.renamed.has(id) && this.objects.get(old[i])?.[0] === aligned) {
          this.renamed.set(id, old[i]);
        }
      });
    }
    const ids = actual.map(id => this.renamed.get(id) ?? id);
    const point = this.objects.get(ids[0])?.[0];
    if (point?.tag === 'Call') {
      const { Call } = JSON.parse(point.raw);
      const expected = handles(Call.args);
      if (Call.method === record.callee && ids.length === expected.length &&
          ids.every((id, i) => id === expected[i] && this.objects.get(id)?.[0] === point)) {
        for (const id of new Set(ids)) this.objects.get(id)!.shift();
        return point;
      }
    }
    // A skipped call invalidates subsequent answers on the affected objects.
    for (const id of ids) this.objects.set(id, []);
  }
}

export class TraceReplay implements AnswerSource {
  private driver!: Driver;
  private readonly points: Point[];
  private stopped?: Stopped;
  private readonly imports = new RecordedCalls();
  private readonly pendingActions = new Set<Point>();
  private running = false;
  private adapting = false;
  // Let the CLI start its context at the most recently supplied answer.
  lastInput?: string;
  private readonly releaseLive: Array<() => void> = [];
  private readonly guest: Point[];
  private readonly inputs = new Map<Point, string>();
  private readonly replies = new Map<number, () => void>();
  private readonly callbacks = new Map<Point, () => void>();
  private readonly actions = new Map<Point, Promise<unknown>>();
  private readonly completions = new Map<MockEnd, Point>();
  private readonly ready = new Map<Point, () => void>();
  private readonly returns = new Map<string, Point>();
  private starting = false;
  private readonly calls = new Map<Point, Promise<void>>();
  private wake?: () => void;
  private failure?: Error;

  constructor(
    private readonly text: string,
    private readonly options: {
      live?: AnswerSource;
      relaxed?: boolean;
      prefix?: boolean;
      interactive?: boolean;
      onPrompt?: () => void;
      onFallback?: (fallback: ReplayFallback) => void;
    } = {},
  ) {
    const document = trace.inspect(text);
    const invalid = document.skipped[0];
    if (invalid) throw new Error(`L${invalid.sourceLine}: ${invalid.message}`);
    const { points } = timeline(document.observations);
    for (const point of points) {
      const row = JSON.parse(point.raw);
      if (point.tag === 'ExportRet') this.returns.set(point.side.val, point);
      const { answer } = row;
      if (options.relaxed) this.imports.add(point, row[point.tag]);
      if (answer !== undefined) {
        if (point.tag !== 'Call' || point.spans[0]?.end) {
          throw new Error(`L${point.sourceLine}: answer belongs only on a pending Call`);
        }
        if (typeof answer !== 'string' || !answer.trim()) {
          throw new Error(`L${point.sourceLine}: expected a WAVE string or "?" for answer`);
        }
        if (!options.prefix && !options.relaxed) throw new Error(`L${point.sourceLine}: pending Call requires Continue or call --resume`);
        this.inputs.set(point, answer);
      }
      if (!options.prefix && !options.relaxed && (point.tag === 'HostRead' || point.tag === 'HostWrite') && !point.spans[0]?.end) {
        throw new Error(`L${point.sourceLine}: Missing HostDone for ${point.side.val}`);
      }
    }
    this.points = points;
    this.guest = points.filter(p => p.side.tag === 'guest');
  }

  durationNs(id?: string) {
    const start = this.guest.find(point => point.tag === 'Export' && point.callId === id);
    const end = start?.spans[0]?.end;
    if (start?.at !== undefined && end?.at !== undefined) return Number(end.at - start.at);
  }

  create(platform: Platform, component: LoadedComponent, log: CallLog) {
    return Driver.create(platform, withWasiShim(component, false), log, {
      answers: this,
      check: { trace: this.text, pairs: true, guide: this.options.relaxed ? 'prefer' : true, prefix: this.options.prefix },
    });
  }

  // Once the guest leaves the recorded path, task IDs and guest positions
  // can change. Reuse each remaining call's own delivery once, in call order.
  private adapt() {
    if (this.adapting) return;
    this.adapting = true;
    const { session } = this.driver.abi;
    if (session.replaying()) session.releaseSchedule();
    for (const point of [...this.ready.keys()].sort((a, b) => a.number - b.number)) {
      this.collect(point);
    }
    for (const [, release] of [...this.replies].sort(([a], [b]) => a - b)) release();
    this.replies.clear();
    for (const release of this.releaseLive.splice(0)) release();
    this.wake?.();
  }

  private checkSchedule() {
    if (!this.options.relaxed || this.adapting) return;
    const { session } = this.driver.abi;
    // An accepted Continue prefix also releases the cursor.
    if (!session.replaying() && (!this.options.prefix || session.remaining())) this.adapt();
  }

  dropped(label: string) {
    if (this.running && this.options.relaxed) this.imports.drop(label);
  }

  readonly answer: AnswerSource['answer'] = (record, func, context, type = func.ret) => {
    const live = () => this.options.live?.answer(record, func, context, type);
    if (!this.running) return live();
    this.wake?.();
    this.checkSchedule();
    const { session } = this.driver.abi;
    const call = this.driver.ctx.host.currentSubtask;
    const start = this.adapting ? undefined : this.guest[session.guestProgress() - 1];
    const recorded = this.options.relaxed ? this.imports.take(record, start) : undefined;
    const end = start?.spans[0]?.end;
    if (this.options.relaxed && start && recorded !== start) this.adapt();
    if (this.options.relaxed && !this.options.prefix && (!end || (type && call?.answer === undefined))) {
      this.adapt();
    }
    if (this.adapting) {
      const delivery = recorded?.spans[0]?.end;
      const body = delivery && JSON.parse(delivery.raw)[delivery.tag];
      const value = delivery ? body?.ret ?? body?.event?.Subtask?.ret ?? body?.result?.Returned?.ret
        : recorded && this.inputs.get(recorded);
      if (!recorded || (type && (!value || value === '?'))) {
        const target = record.self ? `${record.callee}(${record.self})` : record.callee;
        this.options.onFallback?.({ target });
        if (value === '?' && this.options.interactive) {
          this.options.onPrompt?.();
          return undefined;
        }
        return live();
      }
      this.startDue();
      return {
        source: 'JSONL:' + (delivery ?? recorded).sourceLine, value, none: !type,
        ready: delivery && delivery.tag !== 'Ret' ? Promise.resolve() : undefined,
      };
    }
    if (this.options.prefix && start?.tag === 'Call' && !end && start.callId === call?.label) {
      const value = this.inputs.get(start);
      if (value !== undefined && !type) throw new Error(`L${start.sourceLine}: ${record.label} returns nothing`);
      if (this.options.interactive && type && (!value || value === '?')) {
        // A hole prompts directly, bypassing live defaults.
        this.options.onPrompt?.();
        return undefined;
      }
      const input: Answer | undefined = value && value !== '?'
        ? { source: 'JSONL:' + start.sourceLine, value }
        : this.options.live?.answer(record, func, context, type);
      if (!input || value === '?' && input.source === 'default') return undefined;
      if (value && value !== '?') this.lastInput = input.source;
      // Do not let a live reply overtake any other recorded deliveries.
      if (!this.driver.abi.session.replaying()) return input;
      return { ...input, ready: new Promise(resolve => this.releaseLive.push(resolve)) };
    }
    if (!session.replaying()) return live();
    if (!call) throw new Error(`Unrecorded import ${record.label}`);
    if (start?.callId !== call.label || !end) throw new Error(`Missing delivery for ${call.label}`);
    const answer: Answer = {
      source: 'JSONL:' + end.sourceLine, value: call.answer, none: !type,
      durationNs: start.at !== undefined && end.at !== undefined ? Number(end.at - start.at) : undefined,
    };
    if (type && call.answer === undefined) throw new Error(`Missing result for ${call.label}`);
    // The mock now owns any readers handed over in the call.
    this.startDue();
    if (end.tag !== 'Ret' || end.number !== start.number + 1) {
      answer.ready = new Promise(resolve => this.replies.set(end.number, resolve));
    }
    return answer;
  };

  // A failed action can happen while waiting for another chain. Wake that
  // wait immediately and keep the first error, including its source line.
  private fail(point: Point, err: unknown) {
    this.failure ??= replayError(point, err);
    this.wake?.();
  }

  private track<T>(point: Point, promise: Promise<T>) {
    void promise.catch(err => this.fail(point, err));
    return promise;
  }

  // Check after the current turn. A temporarily blocked guest may still
  // be released by another recorded input in the same turn.
  private warnBlockedPair() {
    if (!this.options.onFallback) return;
    const { abi } = this.driver;
    for (const { label, readable, writable } of abi.pairs.rows()) {
      const action = readable.status === 'blocked' && readable.holder === 'guest' ? 'Write'
        : writable.status === 'blocked' && writable.holder === 'guest' ? 'Read' : undefined;
      if (!action) continue;
      const end = abi.mocks.get(label, action === 'Write' ? 'writable' : 'readable');
      if (!end || end.pending || end.done || end.closing) continue;
      this.options.onFallback({ target: label, action });
      return;
    }
  }

  private async until(done: () => boolean) {
    while (!done()) {
      if (this.failure) throw this.failure;
      await new Promise<void>((resolve, reject) => {
        // A live prompt or stream operation can wait for human input.
        const stalled = () => {
          if (this.options.relaxed && !this.adapting) this.adapt();
          else reject(new Error('Replay stalled waiting for the recorded event'));
        };
        const timer = this.adapting && this.options.interactive
          ? setTimeout(() => this.warnBlockedPair(), 0)
          : setTimeout(stalled, 5000);
        this.wake = () => { clearTimeout(timer); resolve(); };
      });
      this.wake = undefined;
    }
    if (this.failure) throw this.failure;
  }

  private async waitFor(promise: Promise<unknown>, scheduled = false) {
    let finished = false;
    void promise.then(() => { finished = true; this.wake?.(); }, () => {});
    // After divergence a later host input may be needed to finish this work.
    await this.until(() => finished || (scheduled && this.adapting));
    return finished;
  }

  private async invoke(text: string, result?: string) {
    const stop = await this.driver.run(text, result, this.options.interactive).catch(err => {
      if (!(err instanceof ResultDiffers)) throw err;
      // Keep expected labels for resource matching, but record changed results.
      if (!this.options.relaxed && !this.driver.lastFailure()) throw err;
    });
    if (stop?.unanswered && (this.options.prefix || this.options.relaxed)) {
      this.stopped = stop;
      this.wake?.();
      return;
    }
    if (stop) throw new Error(stop.reason);
    const failure = this.driver.lastFailure();
    if (failure) {
      // A waitable selection can fail before the guest hook runs.
      const point = this.driver.abi.session.replaying() && this.due();
      if (point) throw replayError(point, failure.output);
      throw new Error(failure.output);
    }
    this.wake?.();
  }

  private startAction(point: Point): Promise<unknown> | undefined {
    const label = point.side.val;
    const { abi, ctx, registry } = this.driver;
    if (point.tag === 'HostReadableDrop') return abi.mocks.get(label, 'readable')?.drop();
    if (point.tag === 'HostWritableDrop') {
      const writer = abi.mocks.get(label, 'writable');
      // Relaxed replay can reach this action before the actual reader drop.
      // An unwritten future writer must wait for jco's peer notification.
      if (this.adapting && writer?.type.kind === 'future' && !writer.done &&
          !abi.pairs.reader(label)?.isDropped()) return;
      return writer?.bound ? writer.drop() : undefined;
    }
    const read = point.tag === 'HostRead';
    const end = abi.mocks.get(label, read ? 'readable' : 'writable');
    // Export arguments and import results can name a writer before jco
    // binds the pair. Lowering retries this before the guest can read it.
    if (!end?.bound) return;
    const body = JSON.parse(point.raw)[point.tag];
    const done = point.spans[0]?.end;
    if (done && !this.adapting) this.completions.set(end, done);
    if (read) return end.read(body.capacity);
    const parsed = parseWaveValue(Vec(end.type._ty), body.items, registry, ctx.mocks, 'ui');
    if (!parsed.ok) throw new Error(parsed.errors.join('; '));
    if (end.type.kind === 'stream') return end.write(parsed.value);
    if (parsed.value.length !== 1) throw new Error(`Expected one item for ${label}`);
    return end.write(parsed.value[0]);
  }

  private tryStart(point: Point) {
    try {
      if (this.options.relaxed) {
        const { session } = this.driver.abi;
        for (const label of [point.side.val, ...point.pairs]) {
          const next = session.nextOnObject(label);
          if (next === undefined || next > point.number) this.pendingActions.delete(point);
          if (next !== point.number) return false;
        }
      }
      const action = this.startAction(point);
      if (!action) return false;
      this.actions.set(point, this.track(point, action));
      return true;
    } catch (err) {
      this.fail(point, err);
      return false;
    }
  }

  private due() {
    return this.points[this.points.length - this.driver.abi.session.remaining()];
  }

  // jco controls readiness. The host controls when it accepts the result.
  private shouldDefer(point?: Point): point is Point {
    const { session } = this.driver.abi;
    if (!point || this.adapting || !session.replaying()) return false;
    const due = this.due();
    if (!due || point.number <= due.number) return false;
    // A task can return a result while its callback is still waiting.
    // Don't hide a missing synchronous guest observation behind that wait.
    if (point.tag === 'ExportRet' && due.side.tag === 'guest' &&
        due.side.val === point.side.val && due.tag !== 'Callback') return false;
    if (!this.options.relaxed) return true;
    // A relaxed guest can already have passed the requested host slot.
    const last = this.guest[session.guestProgress() - 1];
    return !last || last.number < due.number;
  }

  private collect(point: Point) {
    const deliver = this.ready.get(point);
    if (!deliver || this.failure) return false;
    this.ready.delete(point);
    try {
      deliver();
      return true;
    } catch (err) {
      // A trace listener may be running inside an unrelated guest operation.
      this.fail(point, err);
      return false;
    }
  }

  // jco can run the next guest instruction before a promise continuation.
  // Start work synchronously at the accepted position. A write may itself
  // notify us of both its start and its completion before it returns.
  private startDue(fromTrace = false) {
    if (this.starting || this.failure) return;
    this.checkSchedule();
    const { session } = this.driver.abi;
    this.starting = true;
    try {
      if (this.adapting) {
        for (const point of this.pendingActions) {
          if (this.tryStart(point)) this.pendingActions.delete(point);
          if (this.failure) return;
        }
        return;
      }
      for (;;) {
        const point = this.due();
        if (point?.side.tag !== 'host' || this.actions.has(point)) return;
        if (this.collect(point)) continue;
        if (point.tag === 'HostDone') {
          const read = point.spans[0]?.start.tag === 'HostRead';
          const end = this.driver.abi.mocks.get(point.side.val, read ? 'readable' : 'writable');
          const { result } = JSON.parse(point.raw).HostDone;
          // Leave a stream read pending for a recorded EOF. A ready copy
          // always wins a race with cancellation.
          if (result === 'Cancelled') end?.cancel();
          if (!read || result !== 'Dropped') end?.collect();
          if (this.due() !== point && !this.adapting) continue;
          return;
        }
        if (point.tag !== 'HostRead' && point.tag !== 'HostWrite' && !isEndDrop(point)) return;
        // The entry hook runs just before jco checks the set. Let jco
        // enter the wait before starting copies scheduled inside it.
        if (fromTrace && !isEndDrop(point) &&
            this.guest[session.guestProgress() - 1]?.tag === 'WaitableSetWaitStart') return;
        if (!this.tryStart(point)) return; // The end may still be crossing the WIT boundary.
        if (this.adapting) return;
      }
    } finally {
      this.starting = false;
    }
  }

  private async hostAction(point: Point) {
    const label = point.side.val;
    switch (point.tag) {
      case 'HostRead': case 'HostWrite': case 'HostReadableDrop': case 'HostWritableDrop': {
        if (!this.actions.has(point)) {
          if (this.adapting) this.pendingActions.add(point);
          this.startDue();
          if ((point.tag === 'HostWrite' || point.tag === 'HostWritableDrop') && !this.actions.has(point) && !this.adapting) {
            const writer = this.driver.abi.mocks.get(label, 'writable');
            if (writer && !writer.bound) {
              await this.until(() => this.actions.has(point) || writer.bound || this.adapting);
              this.startDue();
            }
          }
        }
        if (this.failure) throw this.failure;
        const action = this.actions.get(point);
        if (!action && this.adapting) return;
        if (!action && this.options.relaxed) {
          this.adapt();
          this.pendingActions.add(point);
          this.startDue();
          return;
        }
        if (!action) throw new Error(`No host end for ${label}`);
        if (isEndDrop(point) && await this.waitFor(action, true)) this.actions.delete(point);
        break;
      }
      case 'HostDone': {
        const start = point.spans[0]?.start;
        const copy = start && this.actions.get(start);
        if (!copy && this.options.relaxed) return;
        if (!start || !copy) throw new Error(`No outstanding copy for ${label}`);
        // startDue can already have cancelled this operation and started
        // its retry. Only the relaxed path needs to cancel without a cursor.
        if (this.adapting && JSON.parse(point.raw).HostDone.result === 'Cancelled' &&
            this.driver.abi.session.nextOnObject(label) === point.number) {
          this.driver.abi.mocks.get(label, start.tag === 'HostRead' ? 'readable' : 'writable')?.cancel();
        }
        if (await this.waitFor(copy, true)) this.actions.delete(start);
        break;
      }
      case 'ExportRet': {
        const start = point.spans[0]?.start;
        const call = start && this.calls.get(start);
        if (!call && this.options.relaxed) return;
        if (!start || !call) throw new Error(`No active export ${label}`);
        if (await this.waitFor(call, true)) this.calls.delete(start);
        break;
      }
    }
  }

  async run(driver: Driver) {
    this.driver = driver;
    const { abi } = driver;
    this.running = true;
    if (this.options.relaxed) abi.session.relaxReplay();
    const wake = () => {
      if (!abi.active) this.failure ??= new Error('Replay stopped');
      this.startDue(true);
      this.wake?.();
    };
    abi.addEventListener('trace', wake);
    const retryPending = () => { if (this.pendingActions.size) this.startDue(); };
    abi.mocks.addEventListener('change', retryPending);
    abi.pairs.addEventListener('change', retryPending);
    abi.mocks.recordedLabels = new WeakMap();
    abi.waitForReturn = task => {
      const point = this.returns.get(task);
      if (!this.shouldDefer(point)) return;
      return new Promise(resolve => this.ready.set(point, resolve));
    };
    // Match the actual copy to its HostDone, including when the host has
    // both ends of one pair. Never synthesize a result for a late copy.
    abi.mocks.deferCompletion = (end, collect) => {
      const point = this.completions.get(end);
      this.completions.delete(end);
      if (!this.shouldDefer(point)) return false;
      this.ready.set(point, collect);
      return true;
    };
    abi.sets.deferCallback = (set, resume) => {
      const { session } = abi;
      if (!session.replaying() || this.due()?.side.tag !== 'host') return false;
      const index = session.guestProgress();
      const next = this.guest[index];
      // Tasks can share a set, and one task can wait on different sets.
      if (next?.tag !== 'Callback' || next.set !== set || next.side.val !== this.guest[index - 1]?.side.val) return false;
      this.callbacks.set(next, resume);
      return true;
    };
    try {
      await this.schedule();
      if (this.stopped) return this.stopped;
      if (this.options.relaxed && (abi.session.remaining() || (!this.options.prefix && this.calls.size))) {
        this.adapt();
      }
      if (!this.options.prefix) {
        if (this.adapting) {
          for (const call of this.calls.values()) await this.waitFor(call);
          for (const [point, action] of this.actions) {
            if (isEndDrop(point) || point.spans[0]?.end) await this.waitFor(action);
          }
        } else abi.session.resume();
      } else {
        if (abi.session.replaying()) throw new Error('Incomplete replay prefix');
        for (const release of this.releaseLive) release();
        // The browser keeps the outstanding calls and their prompts alive.
        // The CLI needs the resulting value or the first unanswered import.
        if (!this.options.interactive) {
          for (const call of this.calls.values()) await this.waitFor(call);
        }
      }
      return this.stopped;
    } finally {
      this.running = false;
      abi.removeEventListener('trace', wake);
      abi.mocks.removeEventListener('change', retryPending);
      abi.pairs.removeEventListener('change', retryPending);
      abi.sets.deferCallback = undefined;
      abi.mocks.recordedLabels = undefined;
      abi.waitForReturn = undefined;
      abi.mocks.deferCompletion = undefined;
    }
  }

  private async schedule() {
    const { abi } = this.driver;
    let progress = 0;
    for (const point of this.points) {
      if (this.stopped) return;
      try {
        this.checkSchedule();
        if (point.side.tag === 'host') {
          await this.hostAction(point);
          continue;
        }
        // Later host inputs can unblock an export. Keep sequential guest
        // calls sequential, particularly when the first is at a UI prompt.
        if (this.adapting && (point.tag === 'Export' || point.tag === 'HostDrop')) {
          for (const [start, call] of this.calls) {
            const end = start.spans[0]?.end;
            if (end && end.number < point.number) {
              await this.waitFor(call);
              this.calls.delete(start);
            }
          }
        }
        if (point.tag === 'Export') {
          const { method, args } = JSON.parse(point.raw).Export;
          const end = point.spans[0]?.end;
          if (!end && !this.options.prefix && !this.options.relaxed) throw new Error(`Missing export result for ${point.side.val}`);
          const result = end ? JSON.parse(end.raw).ExportRet.ret ?? '()' : undefined;
          const run = this.invoke(`${method}(${args.join(', ')})`, result);
          this.calls.set(point, this.track(point, run));
        } else if (point.tag === 'HostDrop') {
          await this.waitFor(this.track(point, this.invoke('drop ' + point.callId)));
        }
        this.callbacks.get(point)?.();
        this.callbacks.delete(point);
        this.replies.get(point.number)?.();
        this.replies.delete(point.number);
        progress++;
        await this.until(() => {
          this.checkSchedule();
          return this.adapting || abi.session.guestProgress() >= progress;
        });
      } catch (err) {
        throw replayError(point, err);
      }
    }
  }
}
