# Gap between component-ui and proxy-component

[proxy-component](https://github.com/chenyan2002/proxy-component) instruments a component to
record, replay, fuzz or mock its imports. Its dialog mode does what component-ui does in the
browser. Ideally a call log from one tool could be replayed by the other. That isn't possible
yet; this file lists what stands in the way. It was written against proxy-component `65e8d8d`.
Both tools now depend on the same wasm-wave fork (`chenyan2002/wasm-tools`, branch
`extend-wave-2`, commit `3e1cf0fd`, crate version 0.263.0), as of proxy-component `aa6ed46`, so
the value encoding below is checked against that.

## proxy-component's trace format

A trace is JSON Lines. Each line is one serde externally tagged `FuncCall`
(`crates/trace/src/lib.rs`):

```
{"ExportArgs":{"method":"docs:calc/calculate@0.1.0.eval","args":["\"1+2\""]}}
{"ImportArgs":{"method":"wasi:io/streams/output-stream@0.2.6.blocking-write-and-flush","args":["#borrow-output-stream-1","[51, 10]"]}}
{"ImportRet":{"method":"wasi:io/streams/output-stream@0.2.6.blocking-write-and-flush","ret":"ok"}}
{"ExportRet":{"method":"docs:calc/calculate@0.1.0.eval","ret":"ok(3)"}}
```

- `args` holds one WAVE string per parameter. For methods, `self` comes first.
- `ret` is `null` for functions without a result.
- Lines that don't parse as a `FuncCall` are skipped silently, so the app's own stdout can be
  mixed in.
- Entries are in call order: `ExportArgs`, then the export's `ImportArgs`/`ImportRet` pairs, then `ExportRet`.

Replay takes entries strictly in order:

- `ExportArgs` must come next when an export is replayed. Its args are parsed with the
  function's types.
- Every import the guest makes takes the next `ImportRet`, and its `ret` is parsed. An
  `ImportArgs` before it is optional; if present, its `method` and `args` must equal the
  replayed call's.
- `ExportRet` is optional; if present, its `method` and `ret` must equal the replayed call's.
- `wasi:cli/exit` needs no `ImportRet`. The replay exits with its argument's status instead.

**`ImportArgs.args` and `ExportRet.ret` are compared as exact strings**, so a writer has to
produce byte for byte what the fork's writer does. `ExportArgs.args` and `ImportRet.ret` only
need to be valid WAVE.

## Value encoding

Both tools read and write [WAVE](https://github.com/bytecodealliance/wasm-tools/tree/main/crates/wasm-wave)
with the same writer and parser: component-ui calls the fork's wasm-wave from
[`crates/bindgen`](../crates/bindgen) ([`src/wave.ts`](../src/wave.ts)). Escaping, floats, bytes, and
the omission of `none` record fields therefore match, e.g. `"it\'s"`, `1000000000000000000000`,
`b"hi"` for `[104, 105]`, `{a: 1}` for `{a: 1, b: none}`. Both reject record fields the type
doesn't have, so a misspelled field, e.g. `{x: 1, lable: some("a")}`, is an error rather than a
`none`.

A `list<u8>` is written `b"…"` when at least 90% of its bytes are printable ASCII, tabs, newlines
or carriage returns, with `\xNN` for any other byte, e.g. `b"temperature: 18.5 \xc2\xb0"`;
otherwise as the list, e.g. `[77, 73, 83, 83, 0]` for `b"MISS\x00"`. Both read either form.

### Handle labels

Each tool chooses its handle labels itself. Both write an owned handle as `#x-1` and a borrowed
one as `#borrow-x-1`, and read only what they write: the label must name the handle's resource,
and have the `borrow-` prefix exactly for a borrow.

| | component-ui | proxy-component |
|---|---|---|
| Owned handle | `#x-1` | `#x-1` |
| Borrowed handle | `#borrow-x-1` | `#borrow-x-1` |
| Reading `#x-1` as a borrow, `#borrow-x-1` as an owned handle, or `#y-1` for an `x` | a parse error | a panic, `invalid handle label` (the `ToRust` impls in `src/traits/wave.rs`) |
| Handle of a host resource | numbered in creation order, from 1, never reused; `host-` prefix when the guest exports a resource of the same name | its handle index, which is reused after a drop |
| Handle of a guest resource | its handle index in jco's table | its handle index in the instrumented component's table; whether the two agree is unverified |
| A new mock instance | `#mock`, when read | none; replay creates one for each owned label it hasn't seen |
| Futures, streams, error-context | not supported | not supported |

Besides the labels proxy-component reads, component-ui reads `#mock`, and ids with the `host-`
prefix, e.g. `#host-y-1`; proxy-component would reject both.

### `#mock-<id>`

component-ui's answers files write a new mock as `#mock-<id>`, e.g. `#mock-y-2` for a new mock
that is to get the id `y-2`, and read it as a new mock, checking it gets that id, in an answer or
in a call's arguments. Like `#mock`, it's an extension of WAVE's handle labels, which
proxy-component doesn't read.

## Function names

| | component-ui (console labels) | proxy-component (trace `method`) |
|---|---|---|
| Function | `wasi:cli/stdout@0.2.0.get-stdout()` | `wasi:cli/stdout@0.2.0.get-stdout` |
| Method | `ns:pkg/iface/x@1.0.0.method(#borrow-x-1, …)`; `self` is the first argument | `ns:pkg/iface/x@1.0.0.method`; `self` is the first of `args` |
| Constructor | `new ns:pkg/iface/x@1.0.0(…)` | `new ns:pkg/iface/x@1.0.0` |
| Static | `ns:pkg/iface/x@1.0.0.func(…)` | `ns:pkg/iface/x@1.0.0.func` |
| World-level function | `func(…)` | not supported |
| Drop | `drop #x-1` | `drop #x-1` |

## What each tool can call and log

- **WASI.** proxy-component instruments every import, WASI included, so a replay needs an
  `ImportRet` for each WASI call. component-ui serves WASI from
  `@bytecodealliance/preview2-shim`, and logs each of its calls with the shim's answer, as
  proxy-component records it. A component-ui replay still runs the shim, but gives the guest the
  recorded answers in place of the shim's, and the shim's own objects for answers with handles;
  past the recording, the shim answers. Without the shim, WASI imports are mocked like any other.
- **Guest-exported resources.** proxy-component records their calls. Its replay calls their
  constructors and static functions, but not their methods (`src/codegen/mod.rs`, `export_funcs`
  skips methods), and can't pass an instance to an export: only the guest creates them, and
  replay doesn't keep the ones it returns, so the generated code panics with `cannot mock`
  (a TODO in `src/traits/mod.rs`, `new_mock`). component-ui calls them.
- **`wasi:cli/exit`.** proxy-component special-cases it during replay. component-ui treats it
  as an ordinary shim call.

## component-ui's answers files

component-ui's CLI writes a run as an answers file (see the [README](../README.md#command-line)),
and so does the UI's console, with **Save logs** in its settings:
`> call` lines for the export calls, and after each, the answers its imports got, in order,
`import(args) = value`. That is close to proxy-component's trace: a call line for `ExportArgs`,
an answer line for an `ImportArgs` and its `ImportRet`. The differences:

- An answers file records every import the guest makes, as proxy-component does. The answers of
  imports implemented in JavaScript and of the WASI shim are marked, `// javascript` and
  `// wasi`, and imports that needed no answer, e.g. those without a result, are written as `//!` lines,
  which a replay doesn't read; proxy-component has an `ImportRet` for each.
- It doesn't record export results (`ExportRet`), but writes them as comments.
- Its calls are written as proxy-component names them, with their arguments. Its handles and
  values differ as above: `#mock` and `#mock-<id>`, and comments, e.g. where instances
  came from.

## What closing the gap would take

1. Done: one WAVE writer and parser for both tools (see [Value encoding](#value-encoding)).
2. Done: structured call records in component-ui ([`src/call-record.ts`](../src/call-record.ts)),
   with the interface, resource, kind, function and WAVE arguments of each call, so a trace
   can be written from them.
3. Done: the same names for calls in both tools, with versions (see
   [Function names](#function-names)).
4. A component-ui recorder that writes the four entry types, with its call records' `callee` as
   the `method`. Its log already has every import call, WASI and JavaScript included, with its
   answer; what remains is writing it in proxy-component's format.
5. A component-ui replayer that answers imports from a trace in order. It already does so from
   its own answers files, WASI included, and stops for whatever a file doesn't cover; what
   remains is reading proxy-component's format.
6. Agreement on the parts that are lossy or unverified: how
   host resource handles are numbered; whether jco's handle indices for guest resources match wasmtime's; and the versions
   of semver-compatible interfaces, which component-ui merges.
