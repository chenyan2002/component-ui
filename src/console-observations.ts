import { isOwnCall, type CallEntry, type ImportEntry, type LogItem } from './call-log';
import type { Point } from './trace-model';

interface Lines {
  before: Point[];
  start: Point;
  beforeResult?: Point[];
  result?: Point;
}

// The console already has interactive WIT calls, answers and export results.
// Link those to the recording and splice every intervening observation into
// its own position. Keep the Answers script and its numbering independent.
export function consoleObservations(entries: LogItem[], points: Point[]) {
  const lines = new Map<CallEntry | ImportEntry, Lines>();
  const starts = new Map<string, Point>();
  for (const point of points) {
    if (point.callId) starts.set(point.tag + point.callId, point);
  }
  let next = 0;
  function take(point: Point) {
    const before = points.slice(next, point.number - 1);
    next = point.number;
    return before;
  }
  function match(entry: CallEntry | ImportEntry) {
    const record = entry.record;
    if (!record || record.kind === 'host') return;
    const exported = record.kind === 'export';
    const key = record.callKind === 'drop'
      ? (exported ? 'HostDrop' : 'GuestDrop') + record.self
      : (exported ? 'Export' : 'Call') + record.traceId;
    const start = starts.get(key);
    if (!start || start.number <= next) return;
    const line: Lines = { before: take(start), start };
    lines.set(entry, line);
    return line;
  }

  function visit(entry: CallEntry | ImportEntry) {
    const line = match(entry);
    if (entry.kind === 'call') {
      for (const child of entry.imports) {
        if (!isOwnCall(entry, child)) visit(child);
      }
    }
    if (!line) return;
    const result = line.start.spans[0]?.end;
    if (!result || result.number <= next) return;
    // Immediate answers share a console row. Waits, callbacks and delayed
    // returns keep their own rows, even if they deliver the same value.
    if (result.tag === 'ExportRet' || (result.tag === 'Ret' && result.number === next + 1)) {
      line.beforeResult = take(result);
      line.result = result;
    }
  }

  for (const entry of entries) {
    if (entry.kind !== 'stream') visit(entry);
  }
  return { lines, rest: points.slice(next) };
}
