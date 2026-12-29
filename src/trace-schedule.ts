import type { Point } from './trace-model';

// The driver observes export returns. Only host operations on ends can move.
export function movable(point: Point) {
  return point.side.tag === 'host' && point.tag !== 'ExportRet';
}

interface Bounds {
  after: number[];
  before: number[];
  // First guest observation known to follow the reader drop, if available.
  readerClosedBy?: number | 'unknown';
}

// A raw proxy handle may have just one candidate in Γ even though the
// guest has another pair that hasn't crossed the WIT boundary yet.
function exactWrite(p: Point) {
  return p.tag === 'Write' && p.with.length === 1 && JSON.parse(p.raw).Write.end === p.with[0];
}

// Equal ranks allow a permutation. Keep every other event in its original
// order, including guest events that don't wait and automatic host completions.
function stableRanks(points: readonly Point[], bounds: Map<Point, Bounds>) {
  const ranks = points.map(p => p.number);
  // Replay starts leading reads inside the import, before returning to
  // the guest. A fresh reader with its first write still to come cannot
  // complete or wake the guest while the other reads are being started.
  for (const call of points) {
    if (call.tag === 'Write' && !exactWrite(call)) break;
    if (call.tag !== 'Call') continue;
    for (let i = call.number; i < points.length; i++) {
      const read = points[i];
      if (read.tag !== 'HostRead' || !call.shared.includes(read.side.val) ||
          read.predecessors.length || read.successors.length !== 1) break;
      const next = points[read.successors[0] - 1];
      if (!exactWrite(next) || next.with[0] !== read.side.val) break;
      ranks[i] = call.number + 1;
    }
  }

  // Once all work has finished, independent final closes can commute.
  // Require evidence for each end, even the ones the dragged drop passes.
  let tail = points.length;
  while (tail && movable(points[tail - 1]) && points[tail - 1].tag === 'HostDrop') tail--;
  if (tail < points.length - 1 && !points.some(p => p.spans.some(span => !span.end))) {
    const last = new Map<string, Point>();
    let group = tail + 1;
    for (const p of points) {
      if (!movable(p)) continue;
      const prior = last.get(p.side.val);
      last.set(p.side.val, p);
      if (p.number <= tail) continue;
      const result = prior?.tag === 'HostDone' && prior.spans.length ? JSON.parse(prior.raw).HostDone.result : undefined;
      if (result === 'Completed' || result === 'Dropped' || typeof bounds.get(p)?.readerClosedBy === 'number') {
        ranks[p.number - 1] = group;
      } else group = p.number + 1;
    }
  }
  return (p: Point) => ranks[p.number - 1];
}

// Index the original recording once. Each edit permutes the same points.
export class TraceSchedule {
  private readonly bounds = new Map<Point, Bounds>();
  private readonly rank: (point: Point) => number;

  constructor(private readonly recorded: readonly Point[], futureReaderDrops?: ReadonlyMap<string, number>) {
    const transfers = new Map<string, Point>();
    const started = new Set<string>();
    const guest = recorded.filter(p => p.side.tag === 'guest');
    // A raw proxy read with no candidate labels could belong to any reader
    // already handed to the guest.
    let unknownRead = 0;
    for (const p of guest) if (p.tag === 'Read' && !p.with.length) unknownRead = p.number;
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
          // An isolated drop on a reader passed into the guest can't
          // wake a copy. Any "with" candidate would give it a chain edge.
          if (point.tag === 'HostDrop' && !point.predecessors.length && !point.successors.length &&
              handoff?.side.tag === 'guest' && handoff.tag !== 'Call' && handoff.number > unknownRead) {
            // The unrecorded reader drop informs warnings and final cleanup.
            // Only the recorded handoff and DAG constrain the move.
            const progress = futureReaderDrops?.get(name);
            const next = progress === undefined ? undefined : guest[progress];
            bounds.readerClosedBy = next && next.number < point.number ? next.number : 'unknown';
          }
          started.add(name);
        }
        if (point.tag === 'HostDrop') {
          started.delete(name);
          transfers.delete(name);
        }
      }
      // A candidate in "with" alone is not a transfer.
      for (const label of point.shared) {
        if (!point.with.includes(label) && !transfers.has(label)) transfers.set(label, point);
      }
    }

    this.rank = stableRanks(recorded, this.bounds);
  }

  // Slots count the events before the block after removing it. Both bounds
  // are inclusive. The unchanged slot is the block's current start.
  range(selected: Point, { order = this.recorded, single = false } = {}) {
    if (!this.bounds.has(selected)) return;
    let start = order.indexOf(selected);
    if (start < 0) return;
    let end = start + 1;
    if (!single) {
      const same = (p: Point) => movable(p) && p.side.val === selected.side.val;
      while (start > 0 && same(order[start - 1])) start--;
      while (end < order.length && same(order[end])) end++;
    }
    const block = order.slice(start, end);
    const rest = [...order.slice(0, start), ...order.slice(end)];
    const positions = new Map(rest.map((p, i) => [p.number, i]));
    let min = 0, max = rest.length;
    for (const point of block) {
      const { after, before } = this.bounds.get(point)!;
      // Internal edges are satisfied by retaining the block's order.
      for (const n of after) min = Math.max(min, (positions.get(n) ?? -1) + 1);
      for (const n of before) max = Math.min(max, positions.get(n) ?? rest.length);
    }

    // The whole proposed order must be sorted by the original ranks.
    // A move can undo a previous inversion, but can't hide one elsewhere.
    const { rank } = this;
    const sorted = (items: Point[]) => items.every((p, i) => !i || rank(items[i - 1]) <= rank(p));
    let stableMin = min, stableMax = max;
    if (!sorted(rest) || !sorted(block)) {
      stableMin = max + 1;
    } else {
      const first = rank(block[0]), last = rank(block[block.length - 1]);
      for (let i = 0; i < rest.length; i++) {
        if (rank(rest[i]) < last) stableMin = Math.max(stableMin, i + 1);
        if (rank(rest[i]) > first) stableMax = Math.min(stableMax, i);
      }
    }
    const reader = this.bounds.get(selected)!.readerClosedBy;
    const readerClosedBy = typeof reader === 'number' ? positions.get(reader)! + 1 : reader;

    function placement(slot: number) {
      if (!Number.isInteger(slot) || slot < min || slot > max) return 'blocked';
      return slot < stableMin || slot > stableMax ? 'conditional' : 'stable';
    }
    function move(slot: number) {
      if (placement(slot) === 'blocked') return;
      return [...rest.slice(0, slot), ...block, ...rest.slice(slot)];
    }
    return { start, block, min, max, stableMin, stableMax, readerClosedBy, placement, move };
  }
}

export type MoveRange = NonNullable<ReturnType<TraceSchedule['range']>>;

// The displayed points are rebuilt when the editor receives a new order.
// Resolve their column back to the original point for all subsequent moves.
export class ScheduleEdits {
  private readonly schedule: TraceSchedule;
  private readonly history: Point[][] = [];
  private order: Point[];

  constructor(private readonly original: Point[], futureReaderDrops?: ReadonlyMap<string, number>) {
    this.order = original;
    this.schedule = new TraceSchedule(original, futureReaderDrops);
  }

  range(column: number, single: boolean) {
    return this.schedule.range(this.order[column], { order: this.order, single });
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
