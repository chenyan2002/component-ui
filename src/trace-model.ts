import type { Observation } from './obj/interfaces/local-bindgen-trace';
import { labelsOf } from './wave';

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
  WaitableSetWaitStart: 'Wait', WaitableSetWaitRet: 'Delivery', WaitableSetPoll: 'Poll', ThreadYield: 'Yield',
  CancelRead: 'Cancel', CancelWrite: 'Cancel', SubtaskCancel: 'Cancel',
};

export interface Span {
  start: Point;
  end?: Point;
  kind: 'call' | 'export' | 'host' | 'read' | 'write' | 'wait';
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
  // Only a named end confirmed by the object chain identifies a pair.
  pair?: string;
  // Additional lanes for this column, including pairs passed in WAVE values.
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

  // A trace may rename the pairs. Learn their labels from the whole recording
  // so an operation (even a final drop) identifies a handle in an earlier value.
  const pairs = new Set<string>();
  const events = observations.map(observation => {
    // Only read event shape and string identities from JSON. All clocks are
    // u64s supplied directly by Rust, including timestamps past 2^53.
    const raw = JSON.parse(observation.raw);
    const tag = Object.keys(raw).find(key => /^[A-Z]/.test(key))!;
    for (const label of observation.with) pairs.add(label);
    if (observation.side.tag === 'host' && tag !== 'ExportRet') pairs.add(observation.side.val);
    return { observation, tag, body: raw[tag], set: raw.set };
  });
  let guestIndex = 0;
  for (const { observation, tag, body, set } of events) {
    // Passing an end is visible on its lane without adding a DAG dependency
    // or changing the candidate ends used to match blocked operations.
    const shared = new Set(observation.with);
    const values = body?.args ?? [body?.ret ?? body?.event?.Subtask?.ret ?? body?.result?.Returned?.ret ?? body?.items];
    for (const value of values) {
      if (typeof value !== 'string' || !value.includes('#')) continue;
      for (const id of labelsOf(value)) {
        const label = '#' + id;
        // Fresh labels are recognizable even before the first operation.
        if (pairs.has(label) || /^(stream|future)-\d+$/.test(id)) shared.add(label);
      }
    }
    const name = observation.side.val;
    shared.delete(name);
    const elapsed = first !== undefined && observation.at !== undefined && observation.at >= first
      ? observation.at - first : undefined;
    const caption = tag === 'CallbackCode' ? body
      : tag === 'WaitableJoin' && !set ? 'Detach' : eventLabels[tag] ?? tag;
    const end = tag === 'GuestReadableDrop' || tag === 'GuestWritableDrop' ? body : body?.end;
    const pair = end?.startsWith('#') && observation.with.length === 1 && observation.with[0] === end ? end : undefined;
    const point: Point = { ...observation, tag, set, pair, shared: [...shared], caption, elapsed, spans: [], successors: [] };
    if (tag === 'WaitableJoin' || tag === 'GuestReadableDrop' || tag === 'GuestWritableDrop') point.member = body;
    for (const n of point.predecessors) points[n - 1]?.successors.push(point.number);
    if (point.side.tag === 'guest') point.guestIndex = guestIndex++;
    points.push(point);
    lane(name).marks.push(point);
    for (const label of shared) {
      const row = lane(label);
      row.marks.push(point);
      // "with" can list candidates for a raw handle. Even one candidate
      // does not identify the end. A WAVE transfer does identify the pair.
      if (label === pair || !point.with.includes(label)) row.ends ??= { start: point };
    }
    const label = point.side.tag === 'host' && tag !== 'ExportRet' ? name : pair;
    if (label) {
      const ends = lane(label).ends ??= { start: point };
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
      case 'SubtaskCancel':
        if (body.result !== 'Blocked') finish(point, 'call', body.subtask);
        break;
      // When the host owns both ends, a write can complete before an
      // earlier read. Only reads carry items, even for an empty result.
      case 'HostRead': case 'HostWrite': start(point, 'host', tag + name); break;
      case 'HostDone': finish(point, 'host', (body.items == null ? 'HostWrite' : 'HostRead') + name); break;
      case 'Read': case 'Write': case 'CancelRead': case 'CancelWrite': {
        const kind = tag.endsWith('Read') ? 'read' : 'write';
        if (body.result !== 'Blocked') finish(point, kind, body.end);
        else if (tag === 'Read' || tag === 'Write') {
          // Raw handles stay on the task even with a single candidate.
          start(point, kind, body.end, pair ?? name);
        }
        break;
      }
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
  const name = { export: 'Export', call: 'Call', host: 'Host copy', read: 'Read wait', write: 'Write wait', wait: 'Wait' };
  return name[span.kind] + ' ' + duration(end - start);
}
