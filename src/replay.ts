import { CallLine, Divergence, Script, ScriptLine } from './answers';
import { CallEntry } from './call-log';
import { Driver, ResultDiffers, Stopped } from './driver';

// Replays calls on a driver, with the imports answered from a `Script`, checking each line of it
// in order: the one replay of a run that the frontends share.

// A call to make, as the console shows it, and the answers file's line of it, if any.
export interface ReplayCall {
  text: string;
  line?: CallLine;
}

// How a replay ended.
export interface ReplayOutcome {
  // The import that stopped the run, as it had no answer, or one that failed.
  stopped?: Stopped;
  // Why the run stopped where the guest's calls differ from the answers, e.g. after an edit.
  diverged?: string;
  // A call that failed, e.g. trapped, leaving answers it would have used: that is why the run
  // differs from the file, not a change of the guest's calls.
  failed?: CallEntry;
  // The file's lines of the calls made, for their comments, and the calls not made.
  callLines: Array<CallLine | undefined>;
  rest: ReplayCall[];
}

// Makes the calls in order, until one stops or the run differs from the script. Once all ran,
// lines of the script left over mean the guest's calls changed.
export async function replay(driver: Driver, script: Script, calls: ReplayCall[]): Promise<ReplayOutcome> {
  let stopped: Stopped | undefined;
  let diverged: string | undefined;
  const callLines: Array<CallLine | undefined> = [];
  let failed: CallEntry | undefined;
  const failedBefore = (line: ScriptLine) => `${failed!.label} failed, with ${failed!.output}, before using the answers from ${line.source} on. `
    + 'Fix the answer that made it fail, e.g. the last it used, or remove the answers it didn\'t use, and run again.';
  const diverge = (err: unknown) => {
    const line = err instanceof Divergence ? err.line : undefined;
    if (failed && line) {
      diverged = failedBefore(line);
    } else {
      diverged = (err as Error).message;
      failed = undefined;
    }
  };
  for (const { text, line } of calls) {
    try {
      script.beginCall(text);
    } catch (err) {
      diverge(err);
      break;
    }
    callLines.push(line);
    const before = driver.lastFailure();
    try {
      stopped = await driver.run(text, line?.result);
    } catch (err) {
      if (!(err instanceof ResultDiffers)) {
        throw err;
      }
      // A call that failed before it used its answers says so, rather than that it failed.
      failed = driver.lastFailure() !== before ? driver.lastFailure() : undefined;
      const unused = script.unused();
      if (failed && unused) {
        diverged = failedBefore(unused);
      } else {
        failed = undefined;
        diverged = `${line!.source}: ${err.message}. If the guest changed, remove the result from the line, or remove this line and the ones after it, and run again.`;
      }
      break;
    }
    failed = driver.lastFailure() !== before ? driver.lastFailure() : undefined;
    if (stopped) {
      break;
    }
  }
  if (!stopped && !diverged) {
    try {
      script.finish();
    } catch (err) {
      diverge(err);
    }
  }
  return { stopped, diverged, failed, callLines, rest: calls.slice(callLines.length) };
}
