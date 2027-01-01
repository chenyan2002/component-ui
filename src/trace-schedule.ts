import type { Point } from './trace-model';

// The driver observes export returns. Only host operations on ends can move.
export function movable(point: Point) {
  return point.side.tag === 'host' && point.tag !== 'ExportRet';
}

// Edits permute the original points, so their dependency numbers never change.
export class TraceSchedule {
  constructor(private readonly recorded: readonly Point[]) {}

  // A slot is the selected event's new zero-based column.
  range(selected: Point, { order = this.recorded } = {}) {
    if (!movable(selected)) return;
    const start = order.indexOf(selected);
    if (start < 0) return;
    const rest = [...order.slice(0, start), ...order.slice(start + 1)];
    const positions = new Map(rest.map((p, i) => [p.number, i]));

    // Only edges touching the selected event can be repaired by inserting it.
    function bounds(edges: 'causal' | 'stability', min = 0, max = rest.length) {
      for (const pred of selected[edges]) min = Math.max(min, positions.get(pred)! + 1);
      for (const [i, point] of rest.entries()) {
        for (const pred of point[edges]) {
          if (pred === selected.number) {
            max = Math.min(max, i);
          } else {
            const j = positions.get(pred)!;
            if (j > i) return { min: rest.length + 1, max: -1, conflict: { pred: rest[j], point } };
          }
        }
      }
      return { min, max };
    }

    const causal = bounds('causal');
    const { min, max } = causal;
    // The inspector reports only the additional edges in G − C.
    const stable = bounds('stability', min, max);
    const { min: stableMin, max: stableMax } = stable;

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
      const conflict = status === 'blocked' ? causal.conflict : stable.conflict;
      if (conflict) {
        const prefix = status === 'blocked' ? 'Blocked' : 'Replay may diverge';
        return `${prefix} · Another edit places ${line(conflict.point)} before its predecessor ${line(conflict.pred)}`;
      }
      const label = selected.side.val;
      const lower = rest[min - 1];
      const closed = lower?.pair === label && (lower.tag === 'GuestReadableDrop' || lower.tag === 'GuestWritableDrop')
        ? `Guest ${lower.tag === 'GuestReadableDrop' ? 'reader' : 'writer'} closed at ${line(lower)}` : undefined;
      if (status === 'blocked') {
        const earlier = slot < min;
        const bound = rest[earlier ? min - 1 : max];
        if (!bound) return 'Blocked · Outside trace';
        if (earlier && bound.handoffs.includes(label)) {
          return `Blocked · ${label} handed over at ${line(bound)}`;
        }
        if (earlier && closed) return 'Blocked · ' + closed;
        return `Blocked · Must ${earlier ? 'follow' : 'precede'} ${bound.caption} at ${line(bound)}`;
      }
      if (status === 'stable') {
        if (closed) return 'Stable · ' + closed;
        return slot !== start && slot === selected.number - 1 ? 'Stable · Recorded position' : 'Stable';
      }
      const early = slot < stableMin;
      const i = early ? stableMin - 1 : stableMax;
      const event = rest[i];
      const relation = (i < start) !== (i < slot) ? 'Crosses' : early ? 'Before' : 'After';
      const target = event.set ?? (event.side.tag === 'host' ? event.side.val : undefined);
      const what = event.caption + (target ? ' on ' + target : '');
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
