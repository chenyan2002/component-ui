import { isEndDrop, type Point } from './trace-model';
import { labelsOf } from './wave';

// The driver observes export returns. Only host operations on ends can move.
export function movable(point: Point) {
  return point.side.tag === 'host' && point.tag !== 'ExportRet';
}

interface Bounds {
  after: number[];
  before: number[];
}

// A closed peer can't observe a new copy or the host's final drop. Only
// accept an explicit pair label, never a raw handle with a candidate in Γ.
function afterClose(points: readonly Point[], close: Point): Point[] {
  const writer = close.tag === 'GuestReadableDrop';
  if (!writer && close.tag !== 'GuestWritableDrop') return [];
  const name = close.pair;
  if (!name) return [];
  const next = (p: Point) => p.successors.map(n => points[n - 1])
    .find(q => movable(q) && q.side.val === name);
  const start = next(close);
  const drop = writer ? 'HostWritableDrop' : 'HostReadableDrop';
  if (!start) return [];
  if (start.tag === drop) return [start];
  if (start.tag !== (writer ? 'HostWrite' : 'HostRead')) return [];
  // Offering handles can change resource ownership even before collection.
  if (writer && labelsOf(JSON.parse(start.raw).HostWrite.items).length) return [];
  const done = start.spans[0]?.end;
  if (!done || next(start) !== done) return [];
  const outcome = JSON.parse(done.raw).HostDone;
  if (outcome.count !== 0 || outcome.result !== 'Dropped') return [];
  const last = next(done);
  return last?.tag === drop ? [start, done, last] : [start, done];
}

// A point may take any rank in its interval. Equal ranks allow a permutation.
function stableRanks(points: readonly Point[]) {
  const intervals: { low: number; high: number; reason?: string | Point }[] =
    points.map(({ number }) => ({ low: number, high: number }));
  // Replay starts leading reads inside the import, before returning to
  // the guest. A fresh reader with its first write still to come cannot
  // complete or wake the guest while the other reads are being started.
  for (const call of points) {
    if (call.tag === 'Write' && !call.pair) break;
    if (call.tag !== 'Call') continue;
    for (let i = call.number; i < points.length; i++) {
      const read = points[i];
      if (read.tag !== 'HostRead' || !call.shared.includes(read.side.val) ||
          read.predecessors.length || read.successors.length !== 1) break;
      const next = points[read.successors[0] - 1];
      if (next.tag !== 'Write' || next.pair !== read.side.val) break;
      intervals[i] = { low: call.number + 1, high: call.number + 1, reason: 'Independent initial reads' };
    }
  }

  // Once all work has finished, independent final closes can commute.
  // Require evidence for each end, even the ones the dragged drop passes.
  let tail = points.length;
  while (tail && isEndDrop(points[tail - 1])) tail--;
  if (tail < points.length - 1 && !points.some(p => p.spans.some(span => !span.end))) {
    const last = new Map<string, Point>();
    let group = tail + 1;
    for (const p of points) {
      if (!movable(p)) continue;
      const prior = last.get(p.side.val);
      last.set(p.side.val, p);
      if (p.number <= tail) continue;
      const result = prior?.tag === 'HostDone' && prior.spans.length ? JSON.parse(prior.raw).HostDone.result : undefined;
      // Only a resolved label proves which future reader the guest closed.
      const closed = p.tag === 'HostWritableDrop' && p.predecessors.some(n => {
        const drop = points[n - 1];
        return drop.tag === 'GuestReadableDrop' && drop.pair === p.side.val;
      });
      if (result === 'Completed' || result === 'Dropped' || closed) {
        intervals[p.number - 1] = { low: group, high: group, reason: 'Independent final drops' };
      } else group = p.number + 1;
    }
  }
  // An intervening host line can turn an adjacent Call/Ret into a deferred
  // answer. Keep these moves inside one invocation and away from imports.
  // Entering a stackful wait changes when jco can start a host copy.
  const boundaries = new Set(['Export', 'HostDrop', 'Call', 'Ret', 'WaitableSetWaitStart', 'WaitableSetWaitRet']);
  const handoffs = new Map<string, number>();
  let limit = points.length;
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i];
    for (const name of p.shared) if (!p.with.includes(name)) handoffs.set(name, i);
    if (p.side.tag !== 'guest') continue;
    if (boundaries.has(p.tag)) limit = i;
    for (const action of afterClose(points, p)) {
      const high = Math.min(limit, handoffs.get(action.side.val) ?? Infinity);
      if (action.number <= high) intervals[action.number - 1] = { low: p.number, high, reason: p };
    }
  }
  return (p: Point) => intervals[p.number - 1];
}

// Index the original recording once. Each edit permutes the same points.
export class TraceSchedule {
  private readonly bounds = new Map<Point, Bounds>();
  private readonly rank: ReturnType<typeof stableRanks>;

  constructor(private readonly recorded: readonly Point[]) {
    const transfers = new Map<string, Point>();
    const started = new Set<string>();
    let pinned: Point | undefined;
    for (const point of recorded) {
      if (!movable(point)) {
        pinned = point;
      } else {
        const name = point.side.val;
        const after = [...point.predecessors];
        const bounds: Bounds = { after, before: [...point.successors] };
        this.bounds.set(point, bounds);
        if (!started.has(name)) {
          // A WAVE value can hand over an end without a cursor edge.
          // Guard both directions when the payload can itself move.
          const handoff = transfers.get(name);
          const transfer = handoff ?? (after.length ? undefined : pinned);
          if (transfer) {
            after.push(transfer.number);
            this.bounds.get(transfer)?.before.push(point.number);
          }
          started.add(name);
        }
        if (isEndDrop(point)) {
          started.delete(name);
          transfers.delete(name);
        }
      }
      // A candidate in "with" alone is not a transfer.
      for (const label of point.shared) {
        if (!point.with.includes(label) && !transfers.has(label)) transfers.set(label, point);
      }
    }

    this.rank = stableRanks(recorded);
  }

  // A slot is the selected event's new zero-based column.
  range(selected: Point, { order = this.recorded } = {}) {
    const bounds = this.bounds.get(selected);
    if (!bounds) return;
    const start = order.indexOf(selected);
    if (start < 0) return;
    const rest = [...order.slice(0, start), ...order.slice(start + 1)];
    const positions = new Map(rest.map((p, i) => [p.number, i]));
    let min = 0, max = rest.length;
    for (const n of bounds.after) min = Math.max(min, positions.get(n)! + 1);
    for (const n of bounds.before) max = Math.min(max, positions.get(n)!);

    // The remaining order must admit nondecreasing ranks. The selected
    // event must also fit after the prefix and before the suffix.
    const { rank } = this;
    const { low, high, reason } = rank(selected);
    let conflict = false;
    let stableMin = min, stableMax = max, floor = 0;
    for (let i = 0; i < rest.length; i++) {
      const other = rank(rest[i]);
      floor = Math.max(floor, other.low);
      if (floor > other.high) {
        conflict = true;
        stableMin = max + 1;
        break;
      }
      if (other.high < low) stableMin = Math.max(stableMin, i + 1);
      if (other.low > high) stableMax = Math.min(stableMax, i);
    }

    function placement(slot: number) {
      if (!Number.isInteger(slot) || slot < min || slot > max) return 'blocked';
      return slot < stableMin || slot > stableMax ? 'conditional' : 'stable';
    }
    // Order holds the original points. Labels in the UI must refer to the
    // displayed JSONL, including blank lines before the first edit. Once a
    // move is committed, the new JSONL has one line per event.
    function explain(slot: number, view = order, committed = false) {
      const status = placement(slot);
      const line = (p: Point) => {
        const i = positions.get(p.number)!;
        return 'L' + (committed ? i + (i >= slot ? 2 : 1) : view[i >= start ? i + 1 : i].sourceLine);
      };
      const closed = (p: Point) => `Guest ${p.tag === 'GuestReadableDrop' ? 'reader' : 'writer'} closed at ${line(p)}`;
      if (status === 'blocked') {
        const earlier = slot < min;
        const bound = rest[earlier ? min - 1 : max];
        if (!bound) return 'Blocked · Outside trace';
        const label = selected.side.val;
        if (earlier && bound.shared.includes(label) && !bound.with.includes(label)) {
          return `Blocked · ${label} handed over at ${line(bound)}`;
        }
        if (earlier && bound.pair === label && (bound.tag === 'GuestReadableDrop' || bound.tag === 'GuestWritableDrop')) {
          return 'Blocked · ' + closed(bound);
        }
        return `Blocked · Must ${earlier ? 'follow' : 'precede'} ${bound.caption} at ${line(bound)}`;
      }
      if (status === 'stable') {
        if (typeof reason === 'object') return 'Stable · ' + closed(reason);
        if (slot === start) return 'Stable';
        if (slot === selected.number - 1) return 'Stable · Recorded position';
        return reason ? 'Stable · ' + reason : 'Stable';
      }
      if (conflict) return 'Replay may diverge · Another edit is outside the stable range';
      // A move can cross waits *inside* its stable interval. Only cite
      // observations whose ranks actually conflict with this placement.
      const early = slot < stableMin;
      const violations = early
        ? rest.slice(slot, stableMin).reverse().filter(p => rank(p).high < low)
        : rest.slice(stableMax, slot).filter(p => rank(p).low > high);
      const event = violations.find(p => p.set && (p.caption === 'Wait' || p.tag === 'WaitableSetPoll'))
        ?? violations.find(p => p.side.tag === 'guest') ?? violations[0];
      if (!event) return 'Replay may diverge';
      const i = positions.get(event.number)!;
      const relation = (i < start) !== (i < slot) ? 'Crosses' : early ? 'Before' : 'After';
      const what = event.caption + (event.set ? ' on ' + event.set : '');
      return `Replay may diverge · ${relation} ${what} at ${line(event)}`;
    }
    function move(slot: number) {
      if (placement(slot) === 'blocked') return;
      return [...rest.slice(0, slot), selected, ...rest.slice(slot)];
    }
    return { start, min, max, stableMin, stableMax, placement, explain, move };
  }
}

export type MoveRange = NonNullable<ReturnType<TraceSchedule['range']>>;

// The displayed points are rebuilt when the editor receives a new order.
// Resolve their column back to the original point for all subsequent moves.
export class ScheduleEdits {
  private readonly schedule: TraceSchedule;
  private readonly history: Point[][] = [];
  private order: Point[];

  constructor(private readonly original: Point[]) {
    this.order = original;
    this.schedule = new TraceSchedule(original);
  }

  range(column: number) {
    return this.schedule.range(this.order[column], { order: this.order });
  }

  move(range: MoveRange, slot: number) {
    const next = range.move(slot);
    if (!next || slot === range.start) return false;
    this.history.push(this.order);
    this.order = next;
    return true;
  }

  undo(column: number, reset: boolean) {
    const selected = this.order[column];
    this.order = reset ? this.original : this.history.pop() ?? this.original;
    return this.order.indexOf(selected);
  }

  get edited() { return this.order.some((p, i) => p !== this.original[i]); }

  // Keep the original bytes until a move actually changes order. A new
  // schedule has never been timed. Preserve WAVE payloads and answer holes.
  text() {
    return this.order.map(p => {
      const { at, overhead, called_at, returned_at, ...event } = JSON.parse(p.raw);
      return JSON.stringify(event);
    }).join('\n') + '\n';
  }
}
