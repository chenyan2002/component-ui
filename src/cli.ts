import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import * as WIT from './wit';
import { callParameters, importKey } from './call-record';
import { InlineAnswers } from './answers';
import { throughLine, withHoles } from './trace-edit';
import { Answer, DEFAULTS_LEVELS, DefaultsLevel } from './answering';
import { answeredValue, CallEntry, CallLog, ImportEntry, isOwnCall, StreamEntry } from './call-log';
import { Driver, Stopped } from './driver';
import { replayTrace, TraceReplay } from './trace-replay';
import { errorText } from './log';
import { collapsedFrames } from './frames';
import { JSPI_SUPPORTED, loadComponent } from './loader';
import { labelsOf } from './wave';
import { byImportName } from './import-observer';
import { importTemplate } from './import-template';
import { nodePlatform } from './platform-node';
import { describeInstance } from './resources';
import { allCallables, Callable, exportCallables, interfaceCallables } from './callables';

const USAGE = `Usage:
  component-ui inspect <component.wasm>
      Shows the exports to call, the mocked imports to answer, and the types they use.
  component-ui template <component.wasm> <pkg>
      Prints a module implementing an imported package, e.g. 'docs:adder/add', in JavaScript,
      with each function and class commented out, for --imports.
  component-ui replay <component.wasm> <recording.jsonl> [--relaxed]
      Replays recorded host actions and checks the guest's observations.
  --relaxed               Allow changed arguments, results and scheduling. Reuse answers in
                          object order. Use --answer for missing results and --trace to save the run.
  component-ui call <component.wasm> [<call>...] [options]
      Calls exports in order, on one instance, e.g. 'iface.func(1, "a")', 'new iface/res(1)'
      or 'iface/res.method(#borrow-res-1)', as the output shows them, with WAVE arguments;
      or continue a JSONL recording with --resume.
  --resume <file>         Continue a JSONL recording and update it in place. Use --trace
                          with a different path to save a branch and keep the original.
  --through <line>        With --resume, replay through this line and replace the rest.
  --answer <answer>       Supply a live import result as 'iface.func(args) = value'. Repeatable.
  --trace <file>          Writes proxy-component JSON Lines with nanosecond timing, calls,
                          drops, async observations and copy payloads. A run waiting for an
                          answer writes the observations so far.
  --defaults <level>      'happy' supplies obvious results, 'none' asks for every result
  --imports <pkg>=<file>  Implements a package in JavaScript for a fresh call
  --from <source>         Print from an answer, e.g. 'JSONL:12' or '--answer 1'
  --all                   Prints the whole run
  --no-wasi-shim          Mock WASI imports. Also for inspect and template.
In values, a handle is a label, e.g. '#x-1', or '#borrow-x-1' for a borrow. Where the host passes
a new host resource, an export's argument or an import's result, a label no live instance has is a
new mock, e.g. '#y-5' or '#y'. A list<u8> may be written
b"…": ASCII, with \\xNN for other bytes, e.g. b"cache MISS\\x00".
Exits with 0 when all calls ran, 2 when an import needs an answer, 3 when a call failed, e.g.
trapped, and 1 on errors.`;

// Exit codes.
const FAILED = 1;
const NEEDS_ANSWER = 2;
const CALL_FAILED = 3;

class UsageError extends Error {}

// The types a type is built from that have names, e.g. an `enum` used in a `list`, by name.
function namedTypes(t: WIT.Type, found: Map<string, WIT.Type>) {
  if (t._typeName && !found.has(t._typeName)) {
    found.set(t._typeName, t);
  }
  if (t instanceof WIT.OptClass || t instanceof WIT.VecClass || t instanceof WIT.StreamClass || t instanceof WIT.FutureClass) {
    namedTypes(t._ty, found);
  } else if (t instanceof WIT.RecordClass || t instanceof WIT.VariantClass) {
    Object.values(t._fields).forEach((ty) => namedTypes(ty, found));
  } else if (t instanceof WIT.TupleClass) {
    t._components.forEach((ty) => namedTypes(ty, found));
  } else if (t instanceof WIT.RecClass && !(t.get_type() instanceof WIT.ResourceClass)) {
    namedTypes(t.get_type()!, found);
  }
}

// A function's signature as a call to it is written, e.g. `exports/x.get-a(self: borrow<x>) -> s32`.
function signature(callee: string, func: WIT.FuncClass, types: Map<string, WIT.Type>, resource?: WIT.ResourceClass): string {
  [...func._args.map(([_, ty]) => ty), ...(func.ret ? [func.ret] : [])].forEach((ty) => namedTypes(ty, types));
  const params = callParameters(func, resource).map(([name, ty]) => `${name}: ${ty.name}`);
  const ret = func.ret ? ` -> ${func.ret.name}` : '';
  return `${func.isAsync ? 'async ' : ''}${callee}(${params.join(', ')})${ret}`;
}

async function inspect(file: string, wasiShim: boolean, print: (line: string) => void) {
  const component = await loadComponent(nodePlatform, await readFile(file), wasiShim);
  const types = new Map<string, WIT.Type>();
  const section = (title: string, callables: Callable[]) => {
    if (callables.length > 0) {
      print(title);
      callables.forEach(({ callee, func, target }) => print(`  ${signature(callee, func, types, target.type === 'func' ? undefined : target.resource)}`));
    }
  };
  // As the UI shows them: the guest's resources under the export that defines them, which
  // others may `use`, and the host's, defined by imports, apart.
  const exports = exportCallables(component.interfaces);
  section('Exports, which `call` calls:', allCallables(exports.interfaces));
  section('Host resources the exports use, whose functions `call` can call too, e.g. to make their arguments:',
    allCallables([], exports.hostResources));
  // As jco names them: world-level functions are imports of their own, e.g. `log-line`.
  const ifaces = byImportName(component.imports);
  const imported = allCallables(component.customImports.flatMap((pkg) => ifaces.get(importKey(pkg)) ?? []).map(interfaceCallables));
  const needsAnswer = ({ func }: Callable) => func.ret !== undefined && func.callKind !== 'constructor';
  section('Mocked imports to answer, unless implemented with --imports:', imported.filter(needsAnswer));
  section('Mocked imports answered on their own, with a new mock for a constructor, and nothing for a function without a result:',
    imported.filter((callable) => !needsAnswer(callable)));
  if (component.customImports.length > 0) {
    print(`Packages to implement with --imports: ${component.customImports.join(', ')}`);
  }
  print(types.size > 0 ? 'Types:' : 'Types: none');
  for (const [name, ty] of types) {
    print(`  ${name} = ${ty.expr}`);
  }
}

// A line the run prints. `source` is where the answer of its import came from, and `header`
// marks the first line of a call.
interface RunLine {
  text: string;
  source?: string;
  header?: boolean;
}

function outputLines(stream: StreamEntry['stream'], text: string, indent: string): RunLine[] {
  const lines = text.replace(/\n$/, '').split('\n');
  // Without the colors of the guest's logs; this isn't a terminal's output.
  return lines.map((line) => ({ text: `${indent}[${stream}] ${line.replace(/\x1b\[[0-9;]*m/g, '')}` }));
}

// A write to stdout or stderr, by its place in the log.
interface Write {
  kind: 'write';
  seq: number;
  stream: StreamEntry['stream'];
  text: string;
}

// How a call or an import ended: its result, e.g. `= 3`, or error and the guest's frames, marked
// with who answered it, e.g. `(JSONL:1)`; `shown` is its value as WAVE renders
// it.
function endingLines(entry: CallEntry | ImportEntry, by: Answer | undefined, shown?: string): string[] {
  if (entry.status === 'pending') {
    return [];
  }
  const marked = (line: string) => (by ? `${line}  (${by.source})` : line);
  if (entry.status === 'ok') {
    return [marked(`= ${(shown ?? entry.output) || '()'}`)];
  }
  return [marked(`! ${entry.output}`), ...collapsedFrames(entry.frames).map((frame) => `  at ${frame}`)];
}

// An import, e.g. `↳ add(1, 2)` and `= 3  (JSONL:1)`; still unanswered, `? u32`.
function importLines(entry: ImportEntry, indent: string): RunLine[] {
  const by = entry.answered?.by;
  const lines = [
    ...(entry.note ? [`~ ${entry.note}`] : []),
    ...(entry.prompt ? [`? ${entry.prompt.type.name}`] : []),
    ...endingLines(entry, by, answeredValue(entry)),
    ...(entry.detail === undefined ? [] : entry.detail.split('\n').map((line) => `| ${line}`)),
  ];
  return [{ text: `${indent}↳ ${entry.record.label}`, source: by?.source }, ...lines.map((text) => ({ text: `${indent}  ${text}` }))];
}

// The run as the console shows it, e.g. `› f(1)`, `  ↳ g(1)` for an import, then `  = 2`: each
// import under the call that made it, with the output written meanwhile, in order.
function runLines(log: CallLog): RunLine[] {
  const lines: RunLine[] = [];
  for (const entry of log.entries) {
    if (entry.kind === 'stream') {
      if (!entry.call) {
        lines.push(...outputLines(entry.stream, entry.text, ''));
      }
    } else if (entry.kind === 'import') {
      lines.push(...importLines(entry, ''));
    } else {
      lines.push({ text: `› ${entry.label}`, header: true });
      // The writes where they happened, e.g. among the WASI calls that wrote them; those with
      // nothing logged in between print together.
      const writes = log.entries.filter((e): e is StreamEntry => e.kind === 'stream' && e.call === entry)
        .flatMap((e) => e.writes.map((w): Write => ({ kind: 'write', stream: e.stream, ...w })));
      const children = [...entry.imports, ...writes].sort((a, b) => a.seq - b.seq);
      let own: ImportEntry | undefined;
      children.forEach((child, i) => {
        const next = children[i + 1];
        if (child.kind === 'write') {
          if (next?.kind === 'write' && next.stream === child.stream) {
            next.text = child.text + next.text;
          } else {
            lines.push(...outputLines(child.stream, child.text, '  '));
          }
        } else if (isOwnCall(entry, child)) {
          // Shown as the call itself, with what an import shows of it, e.g. the response it sent.
          own = child;
          if (child.note) {
            lines.push({ text: `  ~ ${child.note}` });
          }
          if (child.prompt) {
            lines.push({ text: `  ? ${child.prompt.type.name}` });
          }
        } else {
          lines.push(...importLines(child, '  '));
        }
      });
      const by = own?.answered?.by;
      lines.push(...endingLines(entry, by, own && answeredValue(own)).map((text, i) => ({ text: `  ${text}`, source: i === 0 ? by?.source : undefined })));
      lines.push(...(own?.detail === undefined ? [] : own.detail.split('\n').map((line) => ({ text: `  | ${line}` }))));
    }
  }
  return lines;
}

// Prints the run from the import that used the answer from `from`, under the line of the call
// that made it, or all of it.
function printRun(lines: RunLine[], print: (line: string) => void, from?: string) {
  const start = from === undefined ? -1 : lines.findIndex((line) => line.source === from);
  if (start <= 0) {
    lines.forEach((line) => print(line.text));
    return;
  }
  let header = start;
  while (header > 0 && !lines[header].header) {
    header--;
  }
  const kept = lines[header].header && header < start ? [lines[header]] : [];
  const skipped = start - kept.length;
  kept.forEach((line) => print(line.text));
  if (skipped > 0) {
    print(`${kept.length > 0 ? '  ' : ''}… ${skipped} earlier line${skipped === 1 ? '' : 's'}; --all prints them`);
  }
  lines.slice(start).forEach((line) => print(line.text));
}

// The hint at a stop: the type the answer must have, the named types it uses, and the instances
// it could use, e.g. `instances of backend: #backend-4 (from …)`.
function stopHint(driver: Driver, stopped: Stopped, location?: string): string[] {
  const type = stopped.func?.ret;
  if (!type) return [];
  const types = new Map<string, WIT.Type>();
  namedTypes(type, types);
  // Where the instances the call takes came from, e.g. the backend whose name it wants.
  const given = new Set(stopped.record.args.flatMap(labelsOf).map((label) => label.replace(/^borrow-/, '')));
  const instances = [...given].flatMap((id) => {
    const instance = driver.registry.instance(id);
    return instance ? [describeInstance(driver.registry, instance)] : [];
  });
  const origins = instances.length > 0 ? [`  the call takes ${instances.join(', ')}`] : [];
  return [
    `  expects ${type.name}`,
    ...[...types].map(([name, ty]) => `    ${name} = ${ty.expr}`),
    ...origins,
    ...driver.instancesFor([type], 'host').map((line) => `  ${line}`),
    ...(location
      ? [`  ${location}  replace "answer":"?" with a WAVE result string and run again with --resume`]
      : ['  supply the next result with --answer', `    ${stopped.record.label} = <${type.name}>`]),
  ];
}

async function callCommand(file: string, argCalls: string[], values: Record<string, any>, print: (line: string) => void,
  relaxedInput?: string): Promise<number> {
  const level: DefaultsLevel = values.defaults ?? 'happy';
  if (!DEFAULTS_LEVELS.includes(level)) {
    throw new UsageError(`Expected --defaults ${DEFAULTS_LEVELS.join(', ')}, got ${level}`);
  }
  if (!argCalls.length && !values.resume && !relaxedInput) throw new UsageError('Give at least one call or --resume <file>');
  if (values.through !== undefined && !values.resume) throw new UsageError('--through requires --resume');
  if (values.resume && values.imports) throw new UsageError('--resume uses mock imports only');
  const answers = new InlineAnswers(values.answer ?? [], level);
  const importCode: Record<string, string> = {};
  for (const option of values.imports ?? []) {
    const eq = option.lastIndexOf('=');
    if (eq < 0) {
      throw new UsageError(`Expected --imports <pkg>=<file>, got ${option}`);
    }
    importCode[option.slice(0, eq)] = await readFile(option.slice(eq + 1), 'utf8');
  }
  const bytes = await readFile(file);
  let replay: TraceReplay | undefined;
  const input = relaxedInput ?? values.resume;
  if (input) {
    const text = await readFile(input, 'utf8');
    const prefix = values.through === undefined ? text : throughLine(text, Number(values.through));
    replay = new TraceReplay(prefix, { live: answers, prefix: !relaxedInput, relaxed: !!relaxedInput });
  }
  const driver = replay ? await replay.create(nodePlatform, await loadComponent(nodePlatform, bytes, false), new CallLog())
    : await Driver.start(nodePlatform, bytes, answers, importCode, !values['no-wasi-shim']);
  for (const custom of Object.keys(importCode).filter((pkg) => !driver.component.customImports.includes(pkg))) {
    throw new UsageError(`The component imports no ${custom}; it imports ${driver.component.customImports.join(', ')}`);
  }
  let stopped = await replay?.run(driver);
  for (const call of argCalls) {
    if (stopped) break;
    stopped = await driver.run(call);
  }
  const from = values.all ? undefined : values.from ?? answers.lastUsed?.source ?? replay?.lastInput;
  printRun(runLines(driver.log), print, from);
  // The imports whose JavaScript wasn't called, as an argument was a mock, which their notes say.
  const skipped = new Set(driver.log.imports().filter((entry) => entry.note !== undefined).map((entry) => entry.record.callee));
  if (skipped.size > 0) {
    print(`warning: your JavaScript of ${[...skipped].join(', ')} wasn't called where an argument was a mock; those calls were mocked instead`);
  }
  // The run is the guest's as far as it went, unless it differs from the file.
  const error = stopped ? (stopped.unanswered ? undefined : stopped.reason) : answers.unused();
  if (error) {
    print(`stopped: ${error}`);
    return FAILED;
  }
  // Preserve the input on failure. An explicit --trace can still capture a trap.
  const failed = driver.lastFailure();
  const output = values.trace ?? (failed ? undefined : values.resume);
  let location: string | undefined;
  if (output) {
    const text = withHoles(driver.abi.session.snapshot(), driver.log);
    const id = stopped?.record.traceId;
    if (id) {
      const index = text.split('\n').findIndex(line => line.includes('"answer":"?"') && JSON.parse(line).Call?.subtask === id);
      if (index >= 0) location = `${output}:${index + 1}`;
    }
    await writeFile(output, text);
  }
  if (stopped) {
    print(`stopped: ${stopped.reason}`);
    stopHint(driver, stopped, location).forEach(line => print(line));
    return NEEDS_ANSWER;
  }
  if (relaxedInput && !failed) print('Replayed ' + driver.abi.session.snapshot().trim().split('\n').length + ' observations');
  return failed ? CALL_FAILED : 0;
}

// Prints the JavaScript template for an imported package, as the UI's editor starts with it.
async function template(file: string, pkg: string | undefined, wasiShim: boolean, print: (line: string) => void) {
  const component = await loadComponent(nodePlatform, await readFile(file), wasiShim);
  if (!pkg || !component.customImports.includes(pkg)) {
    throw new UsageError(`Give a package to implement: ${component.customImports.join(', ') || 'the component imports none'}`);
  }
  print(importTemplate(component.imports, pkg, 'from --answer'));
}

async function main(argv: string[], print: (line: string) => void = console.log): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      resume: { type: 'string' },
      relaxed: { type: 'boolean' },
      through: { type: 'string' },
      answer: { type: 'string', multiple: true },
      trace: { type: 'string' },
      defaults: { type: 'string' },
      imports: { type: 'string', multiple: true },
      from: { type: 'string' },
      all: { type: 'boolean' },
      'no-wasi-shim': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, file, ...calls] = positionals;
  if (values.help) {
    print(USAGE);
    return 0;
  }
  if (!file || !['inspect', 'template', 'call', 'replay'].includes(command)) {
    throw new UsageError(command ? `Unknown command ${command}` : 'Give a command');
  }
  if (command === 'replay') {
    const allowed = values.relaxed ? ['relaxed', 'answer', 'defaults', 'trace'] : [];
    if (calls.length !== 1 || Object.keys(values).some(key => !allowed.includes(key))) {
      throw new UsageError('Expected replay <component.wasm> <recording.jsonl> [--relaxed]');
    }
    if (values.relaxed) return callCommand(file, [], values, print, calls[0]);
    const component = await loadComponent(nodePlatform, await readFile(file), false);
    const result = await replayTrace(nodePlatform, component, await readFile(calls[0], 'utf8'));
    print('Verified ' + result.trim().split('\n').length + ' observations');
    return 0;
  }
  if (values.relaxed) throw new UsageError('--relaxed requires replay');
  if (command === 'inspect') {
    await inspect(file, !values['no-wasi-shim'], print);
    return 0;
  }
  if (command === 'template') {
    await template(file, calls[0], !values['no-wasi-shim'], print);
    return 0;
  }
  return callCommand(file, calls, values, print);
}

// Imports wait for answers with JSPI, which Node 23 and 24 enable with a flag.
function rerunWithJspi(): number {
  const result = spawnSync(process.execPath, ['--experimental-wasm-jspi', ...process.execArgv, ...process.argv.slice(1)], {
    stdio: 'inherit',
    env: { ...process.env, COMPONENT_UI_JSPI: '1' },
  });
  return result.status ?? FAILED;
}

async function run() {
  // The guest's frames of a trap come after those of its runtime, e.g. Rust's panic handling.
  Error.stackTraceLimit = 200;
  if (!JSPI_SUPPORTED) {
    if (process.env.COMPONENT_UI_JSPI) {
      console.error('This Node has no JSPI (WebAssembly.Suspending); use Node 23 or later.');
      process.exit(FAILED);
    }
    process.exit(rerunWithJspi());
  }
  let code: number;
  try {
    code = await main(process.argv.slice(2));
  } catch (err) {
    console.error(`error: ${errorText(err)}`);
    if (err instanceof UsageError || (err as any)?.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION') {
      console.error(`\n${USAGE}`);
    }
    code = FAILED;
  }
  // A stopped guest can still be waiting on an import. Flush the CLI's
  // output before exiting so a pipe gets the end of long listings and runs.
  await Promise.all([process.stdout, process.stderr].map(stream =>
    new Promise<void>(resolve => stream.write('', () => resolve()))));
  process.exit(code);
}

void run();
