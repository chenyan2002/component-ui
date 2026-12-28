import { type Answer, type AnswerSource } from './answering';
import { trace } from './bindgen';
import { CallLog } from './call-log';
import { Driver, type Stopped } from './driver';
import { withWasiShim, type LoadedComponent } from './loader';
import { errorText } from './log';
import type { Platform } from './platform';
import { timeline, type Point } from './trace-model';
import { parseWaveValue } from './wave';
import { Vec } from './wit';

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

export class TraceReplay implements AnswerSource {
  private driver!: Driver;
  private readonly points: Point[];
  private stopped?: Stopped;
  // Let the CLI start its context at the most recently supplied answer.
  lastInput?: string;
  private readonly releaseLive: Array<() => void> = [];
  private readonly guest: Point[];
  private readonly inputs = new Map<Point, string>();
  private readonly replies = new Map<number, () => void>();
  private readonly copies = new Map<Point, Promise<unknown>>();
  private readonly calls = new Map<string, Promise<void>>();
  private wake?: () => void;
  private failure?: Error;

  constructor(
    private readonly text: string,
    private readonly options: { live?: AnswerSource; prefix?: boolean; interactive?: boolean; onPrompt?: () => void } = {},
  ) {
    const document = trace.inspect(text);
    const invalid = document.skipped[0];
    if (invalid) throw new Error(`L${invalid.sourceLine}: ${invalid.message}`);
    const { points } = timeline(document.observations);
    for (const point of points) {
      const { answer } = JSON.parse(point.raw);
      if (answer !== undefined) {
        if (point.tag !== 'Call' || point.spans[0]?.end) {
          throw new Error(`L${point.sourceLine}: answer belongs only on a pending Call`);
        }
        if (typeof answer !== 'string' || !answer.trim()) {
          throw new Error(`L${point.sourceLine}: expected a WAVE string or "?" for answer`);
        }
        if (!options.prefix) throw new Error(`L${point.sourceLine}: pending Call requires Continue or call --resume`);
        this.inputs.set(point, answer);
      }
      if (!options.prefix && (point.tag === 'HostRead' || point.tag === 'HostWrite') && !point.spans[0]?.end) {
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
      check: { trace: this.text, pairs: true, guide: true, prefix: this.options.prefix },
    });
  }

  // session.call has already matched the import and obtained its WAVE
  // answer from the cursor's subtask queue. Preserve synchronous returns.
  readonly answer: AnswerSource['answer'] = (record, func, context, type = func.ret) => {
    this.wake?.();
    const start = this.driver && this.guest[this.driver.abi.session.guestProgress() - 1];
    const call = this.driver?.ctx.host.currentSubtask;
    const end = start?.spans[0]?.end;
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
    if (this.driver && !this.driver.abi.session.replaying()) {
      return this.options.live?.answer(record, func, context, type);
    }
    if (!call) throw new Error(`Unrecorded import ${record.label}`);
    if (start?.callId !== call.label || !end) throw new Error(`Missing delivery for ${call.label}`);
    const answer: Answer = {
      source: 'JSONL:' + end.sourceLine, value: call.answer, none: !type,
      durationNs: start.at !== undefined && end.at !== undefined ? Number(end.at - start.at) : undefined,
    };
    if (type && call.answer === undefined) throw new Error(`Missing result for ${call.label}`);
    // JS imports can start reading their arguments before returning a
    // promise. The guest's next instruction may already be a matching write.
    for (let i = start.number; i < this.points.length; i++) {
      const next = this.points[i];
      if (next.tag !== 'HostRead' && next.tag !== 'HostWrite') break;
      this.startCopy(next);
    }
    if (end.tag !== 'Ret' || end.number !== start.number + 1) {
      answer.ready = new Promise(resolve => this.replies.set(end.number, resolve));
    }
    return answer;
  };

  // A failed action can happen while waiting for another chain. Wake that
  // wait immediately and keep the first error, including its source line.
  private track<T>(point: Point, promise: Promise<T>) {
    void promise.catch(err => {
      this.failure ??= new Error(`L${point.sourceLine}: ${errorText(err)}`);
      this.wake?.();
    });
    return promise;
  }

  private async until(done: () => boolean) {
    while (!done()) {
      if (this.failure) throw this.failure;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Replay stalled waiting for the recorded event')), 5000);
        this.wake = () => { clearTimeout(timer); resolve(); };
      });
      this.wake = undefined;
    }
    if (this.failure) throw this.failure;
  }

  private async waitFor(promise: Promise<unknown>) {
    let finished = false;
    void promise.then(() => { finished = true; this.wake?.(); }, () => {});
    await this.until(() => finished);
  }

  private async invoke(text: string, result?: string) {
    const stop = await this.driver.run(text, result, this.options.interactive);
    if (stop?.unanswered && this.options.prefix) {
      this.stopped = stop;
      this.wake?.();
      return;
    }
    if (stop) throw new Error(stop.reason);
    const failure = this.driver.lastFailure();
    if (failure) throw new Error(failure.output);
    this.wake?.();
  }

  private startCopy(point: Point) {
    if (this.copies.has(point)) return;
    const label = point.side.val;
    const { abi, ctx, registry } = this.driver;
    const read = point.tag === 'HostRead';
    const end = abi.mocks.get(label, read ? 'readable' : 'writable');
    if (!end) throw new Error(`No host ${read ? 'reader' : 'writer'} for ${label}`);
    const body = JSON.parse(point.raw)[point.tag];
    const start = () => {
      if (read) return end.read(body.capacity);
      const parsed = parseWaveValue(Vec(end.type._ty), body.items, registry, ctx.mocks, 'ui');
      if (!parsed.ok) throw new Error(parsed.errors.join('; '));
      if (end.type.kind === 'stream') return end.write(parsed.value);
      if (parsed.value.length !== 1) throw new Error(`Expected one item for ${label}`);
      return end.write(parsed.value[0]);
    };
    this.copies.set(point, this.track(point, start()));
  }

  private async hostAction(point: Point) {
    const label = point.side.val;
    switch (point.tag) {
      case 'HostRead': case 'HostWrite':
        this.startCopy(point);
        break;
      case 'HostDone': {
        const start = point.spans[0]?.start;
        const copy = start && this.copies.get(start);
        if (!start || !copy) throw new Error(`No outstanding copy for ${label}`);
        await this.waitFor(copy);
        this.copies.delete(start);
        break;
      }
      case 'HostDrop': {
        const { mocks } = this.driver.abi;
        const end = mocks.get(label, 'readable') ?? mocks.get(label, 'writable');
        if (!end) throw new Error(`No host end for ${label}`);
        await this.waitFor(this.track(point, end.drop()));
        break;
      }
      case 'ExportRet': {
        const call = this.calls.get(label);
        if (!call) throw new Error(`No active export ${label}`);
        await this.waitFor(call);
        this.calls.delete(label);
        break;
      }
    }
  }

  async run(driver: Driver) {
    this.driver = driver;
    const { abi } = driver;
    const wake = () => this.wake?.();
    abi.addEventListener('trace', wake);
    abi.mocks.recordedLabels = new WeakMap();
    try {
      await this.schedule();
      if (!this.options.prefix) {
        abi.session.resume();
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
      abi.removeEventListener('trace', wake);
      abi.mocks.recordedLabels = undefined;
    }
  }

  private async schedule() {
    const { abi } = this.driver;
    let progress = 0;
    for (const point of this.points) {
      try {
        if (point.side.tag === 'host') {
          await this.hostAction(point);
          continue;
        }
        if (point.tag === 'Export') {
          const { method, args } = JSON.parse(point.raw).Export;
          const end = point.spans[0]?.end;
          if (!end && !this.options.prefix) throw new Error(`Missing export result for ${point.side.val}`);
          const result = end ? JSON.parse(end.raw).ExportRet.ret ?? '()' : undefined;
          const run = this.invoke(`${method}(${args.join(', ')})`, result);
          this.calls.set(point.side.val, this.track(point, run));
        } else if (point.tag === 'HostDrop') {
          await this.waitFor(this.track(point, this.invoke('drop ' + point.callId)));
        }
        this.replies.get(point.number)?.();
        this.replies.delete(point.number);
        progress++;
        await this.until(() => abi.session.guestProgress() >= progress);
      } catch (err) {
        throw new Error(`L${point.sourceLine} (${point.tag}): ${errorText(err)}`);
      }
    }
  }
}
