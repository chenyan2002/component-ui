import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { trace } from '../../src/bindgen';
import type { LoadedComponent } from '../../src/loader';
import { nodePlatform } from '../../src/platform-node';
import { timeline, type Point } from '../../src/trace-model';
import { replayTrace } from '../../src/trace-replay';
import { TraceSchedule } from '../../src/trace-schedule';
import { observations } from '../recording';

// Run every distinct stable single move. For longer sequences, sample
// across the available moves at each depth and reuse the original graph.
export async function replayStable(t: TestContext, component: LoadedComponent, text: string, name = t.name) {
  const baseline = await replayTrace(nodePlatform, component, text);
  const { points } = timeline(trace.inspect(text).observations);
  const schedule = new TraceSchedule(points);
  const input = observations(text, false).map(row => JSON.stringify(row));
  // A proxy recording can use raw handles. Compare with the exact labels
  // recovered in the unedited execution, keeping each event's original ID.
  const expected = observations(baseline, false);
  const key = (order: Point[]) => order.map(p => p.number).join(',');
  const seen = new Set([key(points)]);
  let permitted = 0, stable = 0;
  let frontier = [{ order: points, path: '' }];
  const counts: number[] = [];
  for (let depth = 1; depth <= 4 && frontier.length; depth++) {
    const next: typeof frontier = [];
    for (const { order, path } of frontier) {
      for (const point of points) {
        const range = schedule.range(point, { order });
        if (!range) continue;
        assert.equal(range.placement(range.start), 'stable');
        if (depth === 1) {
          // Count destinations per event, excluding its unchanged position.
          permitted += range.max - range.min;
          stable += range.stableMax - range.stableMin;
        }
        for (let slot = range.stableMin; slot <= range.stableMax; slot++) {
          if (slot === range.start) continue;
          const moved = range.move(slot)!;
          const id = key(moved);
          if (seen.has(id)) continue;
          seen.add(id);
          next.push({ order: moved, path: path + ` L${point.sourceLine}→${slot + 1}` });
        }
      }
    }
    const width = depth === 1 ? next.length : Math.min(12, next.length);
    frontier = [];
    for (let i = 0; i < width; i++) {
      const step = next[Math.floor(i * (next.length - 1) / Math.max(1, width - 1))];
      const moved = step.order.map(p => input[p.number - 1]).join('\n');
      try {
        const actual = await replayTrace(nodePlatform, component, moved);
        assert.deepEqual(observations(actual, false), step.order.map(p => expected[p.number - 1]));
      } catch (cause) {
        throw new Error(`${name} failed after stable edits (original line → new position)${step.path}`, { cause });
      }
      frontier.push(step);
    }
    counts.push(width);
  }
  if (permitted) {
    t.diagnostic(`${name} — ${stable}/${permitted} stable moves, distinct replays by depth [${counts.join(', ')}]`);
  }
  return baseline;
}
