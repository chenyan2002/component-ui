import type { CallLog } from './call-log';

// Only outstanding mock prompts get holes. An unresolved async import can
// already have a host result scheduled, or be waiting on live JavaScript.
// Keep the actual event and its u64 clocks byte-for-byte intact.
export function withHoles(text: string, log?: CallLog): string {
  const pending = new Set(log?.imports().flatMap(entry =>
    entry.prompt && !entry.answered && entry.record.traceId ? [entry.record.traceId] : []));
  if (!pending.size) return text;
  return text.split('\n').map(line => {
    if (!line.includes('"Call"') || !pending.has(JSON.parse(line).Call?.subtask)) return line;
    return line.replace(/}$/, ',"answer":"?"}');
  }).join('\n');
}

export function throughLine(text: string, line: number) {
  const lines = text.trimEnd().split('\n');
  if (!Number.isSafeInteger(line) || line < 1 || line > lines.length) throw new Error(`Invalid trace line ${line}`);
  return lines.slice(0, line).join('\n') + '\n';
}
