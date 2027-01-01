import type { Observation } from './obj/interfaces/local-bindgen-trace';

export function duration(ns: bigint): string {
  if (ns < 1000n) return ns + ' ns';
  const [factor, unit] = ns < 1_000_000n ? [1e3, 'µs'] : ns < 1_000_000_000n ? [1e6, 'ms'] : [1e9, 's'];
  return Number((Number(ns) / factor).toFixed(2)) + ' ' + unit;
}

const eventLabels: Record<string, string> = {
  ExportRet: 'Return', Ret: 'Result', GuestDrop: 'Drop', HostDrop: 'Drop',
  GuestReadableDrop: 'Drop reader', GuestWritableDrop: 'Drop writer',
  WaitableSetNew: 'New set', WaitableSetDrop: 'Drop set', WaitableJoin: 'Join',
  HostReadableDrop: 'Drop reader', HostWritableDrop: 'Drop writer',
  HostRead: 'Read', HostWrite: 'Write', HostDone: 'Done',
  WaitableSetWaitStart: 'Wait', WaitableSetWaitRet: 'Delivery', WaitableSetPoll: 'Poll',
  ReadStart: 'Start read', WriteStart: 'Start write', TaskReturn: 'Task return',
  ThreadYieldStart: 'Yield', ThreadYield: 'Resume',
  CancelRead: 'Cancel', CancelWrite: 'Cancel', SubtaskCancelStart: 'Cancel', SubtaskCancel: 'Cancel result',
};

export interface Span {
  start: Point;
  end?: Point;
  kind: 'call' | 'export' | 'host' | 'read' | 'write' | 'wait' | 'yield' | 'cancel';
  track: number;
  hostTime?: bigint;
  delivery?: bigint;
}

export interface Point extends Observation {
  tag: string;
  guestIndex?: number;
  set?: string;
  member?: string;
  source?: string;
  shared: string[];
  // The task, subtask or resource of a corresponding WIT log entry.
  callId?: string;
  caption: string;
  elapsed?: bigint;
  spans: Span[];
  successors: number[];
}

export function isEndDrop(point: Point) {
  return point.tag === 'HostReadableDrop' || point.tag === 'HostWritableDrop';
}

export interface Lane {
  label: string;
  marks: Point[];
  spans: Span[];
  tracks: number;
  // First confirmed appearance and explicit drops, independent of copy spans.
  ends?: { start: Point; reader?: Point; writer?: Point };
}

// Reconstruct only the selected set, up to this observation. A delivery
// consumes an event, not the membership. Keep the join for raw handle reuse.
export function membersAt(points: readonly Point[], point: Point) {
  if (!point.set) return;
  const members = new Map<string, Point>();
  for (const p of points) {
    if (p.number > point.number) break;
    if (p.set === point.set && (p.tag === 'WaitableSetNew' || p.tag === 'WaitableSetDrop')) members.clear();
    if (!p.member) continue;
    if (p.tag === 'WaitableJoin' && p.set === point.set) members.set(p.member, p);
    else members.delete(p.member); // Detach, move to another set, or drop.
  }
  return members;
}

// Pairing explains durations. Only the upstream inspector defines DAG edges.
// A single delivery may join several lanes, but remains one observation.
export function timeline(observations: Observation[]) {
  const lanes = new Map<string, Lane>();
  const points: Point[] = [];
  // jco queues host reads on the same stream in submission order.
  const open = new Map<string, Span[]>();
  const first = observations[0]?.at;
  function lane(label: string) {
    let row = lanes.get(label);
    if (!row) {
      row = { label, marks: [], spans: [], tracks: 1 };
      lanes.set(label, row);
    }
    return row;
  }
  function start(point: Point, kind: Span['kind'], id: string, row = point.side.val) {
    const span = { start: point, kind, track: 0 };
    point.spans.push(span);
    lane(row).spans.push(span);
    const queue = open.get(kind + id);
    if (queue) queue.push(span);
    else open.set(kind + id, [span]);
  }
  function finish(point: Point, kind: Span['kind'], id: string) {
    const queue = open.get(kind + id);
    const span = queue?.shift();
    if (!span) return;
    if (!queue?.length) open.delete(kind + id);
    span.end = point;
    point.spans.push(span);
    const { at, calledAt, returnedAt, overhead } = point;
    if (kind !== 'call' || at === undefined || span.start.at === undefined) return;
    if (calledAt !== undefined && returnedAt !== undefined &&
        span.start.at <= calledAt && calledAt <= returnedAt && returnedAt <= at) {
      span.hostTime = returnedAt - calledAt;
      span.delivery = at - returnedAt;
    } else if (point.tag === 'Ret' && point.number === span.start.number + 1 && overhead !== undefined &&
               calledAt === undefined && returnedAt === undefined && at >= span.start.at + overhead) {
      span.hostTime = at - span.start.at - overhead;
    }
  }

  let guestIndex = 0;
  for (const observation of observations) {
    const raw = JSON.parse(observation.raw);
    const tag = Object.keys(raw).find(key => /^[A-Z]/.test(key))!;
    const body = raw[tag];
    const set = raw.set;
    const { pair, pairs, handoffs } = observation;
    const shared = new Set([...pairs, ...handoffs]);
    const name = observation.side.val;
    shared.delete(name);
    const elapsed = first !== undefined && observation.at !== undefined && observation.at >= first
      ? observation.at - first : undefined;
    const caption = tag === 'CallbackCode' ? body
      : tag === 'WaitableJoin' && !set ? 'Detach' : eventLabels[tag] ?? tag;
    const point: Point = { ...observation, tag, set, shared: [...shared], caption, elapsed, spans: [], successors: [] };
    if (tag === 'WaitableJoin' || tag === 'GuestReadableDrop' || tag === 'GuestWritableDrop') point.member = body;
    for (const n of point.causal) points[n - 1]?.successors.push(point.number);
    if (point.side.tag === 'guest') point.guestIndex = guestIndex++;
    points.push(point);
    lane(name).marks.push(point);
    for (const label of shared) {
      const row = lane(label);
      row.marks.push(point);
      if (handoffs.includes(label)) row.ends ??= { start: point };
    }
    if (pair) {
      const ends = lane(pair).ends ??= { start: point };
      if (tag === 'GuestReadableDrop' || tag === 'HostReadableDrop') ends.reader = point;
      if (tag === 'GuestWritableDrop' || tag === 'HostWritableDrop') ends.writer = point;
    }
    const waitId = name + '/' + set;
    switch (tag) {
      case 'Export': point.callId = name; start(point, 'export', name); break;
      case 'ExportRet': finish(point, 'export', name); break;
      case 'Call': point.callId = body.subtask; start(point, 'call', body.subtask); break;
      case 'GuestDrop': case 'HostDrop': point.callId = body ?? undefined; break;
      case 'Ret': finish(point, 'call', body.subtask); break;
      case 'ThreadYieldStart': start(point, 'yield', name); break;
      case 'ThreadYield': finish(point, 'yield', name); break;
      case 'SubtaskCancelStart': start(point, 'cancel', body); break;
      case 'SubtaskCancel':
        if (body.result !== 'Blocked') finish(point, 'call', body.subtask);
        finish(point, 'cancel', body.subtask);
        break;
      // When the host owns both ends, a write can complete before an
      // earlier read. Only reads carry items, even for an empty result.
      case 'HostRead': case 'HostWrite': start(point, 'host', tag + name); break;
      case 'HostDone': finish(point, 'host', (body.items == null ? 'HostWrite' : 'HostRead') + name); break;
      // Synchronous copies return on the entering thread. Blocked async
      // copies follow the end, even if another thread receives the result.
      case 'ReadStart': case 'WriteStart':
        start(point, tag === 'ReadStart' ? 'read' : 'write', name, pair ?? name);
        break;
      case 'Read': case 'Write': {
        const kind = tag === 'Read' ? 'read' : 'write';
        if (body.result === 'Blocked') start(point, kind, body.end, pair ?? name);
        else finish(point, kind, name);
        break;
      }
      case 'CancelRead': case 'CancelWrite':
        if (body.result !== 'Blocked') finish(point, tag === 'CancelRead' ? 'read' : 'write', body.end);
        break;
      case 'WaitableSetWaitStart': start(point, 'wait', waitId); break;
      case 'CallbackCode':
        if (body === 'Wait' && set) start(point, 'wait', 'callback/' + waitId);
        break;
      case 'Callback': case 'WaitableSetWaitRet': case 'WaitableSetPoll': {
        point.source = body?.source;
        const event = body?.event;
        if (event?.Subtask || event === 'SubtaskCancelled') finish(point, 'call', body.source);
        if (event?.StreamRead || event?.FutureRead) finish(point, 'read', body.source);
        if (event?.StreamWrite || event?.FutureWrite) finish(point, 'write', body.source);
        if (tag === 'WaitableSetWaitRet') finish(point, 'wait', waitId);
        if (tag === 'Callback' && set && event) finish(point, 'wait', 'callback/' + waitId);
        break;
      }
    }
  }
  // The export runs above the markers. Reuse the first vacant track below
  // them for each import or copy, so concurrent waits stay distinguishable.
  for (const row of lanes.values()) {
    const ends: number[] = [];
    for (const span of row.spans) {
      if (span.kind === 'export') continue;
      const free = ends.findIndex(end => end <= span.start.number);
      span.track = free < 0 ? ends.length : free;
      ends[span.track] = span.end?.number ?? Infinity;
    }
    row.tracks = Math.max(1, ends.length);
  }
  return { points, lanes: [...lanes.values()], pending: open.size > 0 };
}

export function spanTime(span: Span) {
  if (span.hostTime !== undefined) return 'Host ' + duration(span.hostTime);
  const end = span.end?.at;
  const start = span.start.at;
  if (end === undefined || start === undefined || end < start) return;
  const name = {
    export: 'Export', call: 'Call', host: 'Host copy', wait: 'Wait', yield: 'Yield', cancel: 'Cancel',
    read: span.start.tag === 'ReadStart' ? 'Read' : 'Read wait',
    write: span.start.tag === 'WriteStart' ? 'Write' : 'Write wait',
  };
  return name[span.kind] + ' ' + duration(end - start);
}
