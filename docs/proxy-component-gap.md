# Historical gap between component-ui and proxy-component

This comparison describes the previous answers file format. See [P3 in Component UI](p3.md) for current JSONL replay.

[proxy-component](https://github.com/chenyan2002/proxy-component) instruments a component to
record, replay, fuzz or mock its imports. Its dialog mode does what component-ui does in the
browser. A trace that one tool writes replays in the other, as far as this file says. It was
checked against proxy-component `b250b0e`. Both tools use the same Γ (proxy-component's
`crates/gamma`, see [gamma.md](gamma.md)) and the same wasm-wave fork
(`chenyan2002/wasm-tools`, branch `extend-wave-2`, crate version 0.263.0).

## The trace format

A trace is JSON Lines. Each line is one serde externally tagged `FuncCall`
(proxy-component's `crates/trace/src/lib.rs`, mirrored in [`src/trace.ts`](../src/trace.ts)):

```
{"ExportArgs":{"method":"test:guest/api@0.1.0.run","args":["{x: 2, y: 0}","#borrow-c"]}}
{"ImportArgs":{"method":"test:host/types@0.1.0.open","args":["\"tmp\""]}}
{"ImportRet":{"method":"test:host/types@0.1.0.open","ret":"ok(#t)"}}
{"ImportDrop":{"handle":"#t"}}
{"ExportRet":{"method":"test:guest/api@0.1.0.run","ret":"[7, 0, 0, 0]"}}
{"ExportDrop":{"handle":"#c"}}
```

- `args` holds one WAVE value per parameter; for a method, `self` comes first. `ret` is `null`
  for a function without a result.
- `ExportDrop` is the host dropping a guest resource; `ImportDrop` is the guest dropping a
  host one.
- Entries are in call order, and both tools replay them strictly in order: each call, import
  and drop must be the next entry, with the same method and arguments, and a result that differs
  stops the replay.

component-ui reads a trace with `--answers run.jsonl` into the lines of an answers file, and
`--trace run.jsonl` writes a run as one (see the [README](../README.md#command-line)). Both
come from the same lines, so a trace and the answers file `--save` writes replay alike.

## Values and labels

Both tools read and write [WAVE](https://github.com/bytecodealliance/wasm-tools/tree/main/crates/wasm-wave)
with the fork's writer and parser: component-ui calls it from [`crates/bindgen`](../crates/bindgen)
([`src/wave.ts`](../src/wave.ts)). Escaping, floats, bytes and the omission of `none` record
fields match, e.g. `"it\'s"`, `1000000000000000000000`, `b"hi"` for `[104, 105]`, and `{a: 1}`
for `{a: 1, b: none}`. Both read `{a: 1, b: none}` too, and reject fields the type doesn't have.

Handles are labels, which Γ binds to resources: `#x-1` for an owned handle, `#borrow-x-1` for a
borrow. Labels are names: a trace may use any, e.g. `#c`, and a label may be used again once its
binding has ended. Where the host gives the guest a resource, e.g. an import's result or an
export's argument, a label Γ hasn't bound is a new resource under that label: a mock in
component-ui. New labels are numbered `<resource>-<n>` by Γ's counter in both tools.

Function names are the same, with versions:

| | `method` |
|---|---|
| Function | `wasi:cli/stdout@0.2.0.get-stdout` |
| Method | `ns:pkg/iface/x@1.0.0.method`, with `self` the first of `args` |
| Constructor | `new ns:pkg/iface/x@1.0.0` |
| Static | `ns:pkg/iface/x@1.0.0.func` |

## Checked

[`tests/fixtures/proxy-run`](../tests/fixtures/proxy-run) copies proxy-component's fixture guest,
built, its hand-written `lend.trace`, and the trace its `make test-fixture` records of the guest.
component-ui replays both, and writes them again byte for byte, but for `lend.trace`'s
`label: none`, which WAVE leaves out. The recorded trace makes, moves, lends and drops sessions,
calls imports in their destructors, and has two resources named `counter`.

## What still differs

- **A destructor's imports, in component-ui.** Where the guest drops its own resource during an
  export call, and its destructor calls an import, jco 1.40.0's JSPI makes the import suspend,
  though jco runs the destructor from JavaScript, and the guest traps with `trying to suspend JS
  frames`. The fixture's recorded trace leaves out the call to `end` for this. It needs a fix in
  jco.
- **proxy-component replaying component-ui's traces** is untested: no fixture in its repository
  replays a trace component-ui wrote.
- **What a trace can't say.** A call that trapped, or that hadn't returned when the run stopped,
  has no `ExportRet`. component-ui doesn't check its result; proxy-component's replay expects an
  `ExportRet` after every call. An answers file says `= !trap`. Nor does a trace have an answers
  file's comments, `= ?` holes, or which answers were the happy path's.
- **The UI's direct calls on the host**, e.g. making a host resource to pass to an export,
  aren't in component-ui's traces: they don't cross into the guest. A replay makes a mock in place
  of what they made, under its label.
- **WASI.** proxy-component records every import, WASI included. component-ui serves WASI from
  `@bytecodealliance/preview2-shim` and records each of its calls; a replay still runs the shim,
  but gives the guest the trace's answers, and its own objects under the trace's labels. Without
  the shim, WASI imports are mocked like any other. `wasi:cli/exit` has no `ImportRet` in either:
  proxy-component exits with its status, component-ui traps.
- **Lines that aren't a `FuncCall`.** proxy-component skips every line that doesn't parse as
  one, so a program's output can be mixed in. component-ui skips lines that aren't JSON, and
  rejects JSON that isn't a `FuncCall`.
- **Versions of semver-compatible interfaces.** component-ui merges them, e.g.
  `wasi:io/streams@0.2.0` into `@0.2.3`, and names their functions with the merged version, but a
  trace's `method` must name the version the guest imports.
- **World-level functions**, e.g. `import log-line: func(text: string)`, which component-ui
  names `log-line`, aren't supported by proxy-component.
- **Concurrent export calls.** Γ ends one call's lent bindings at a time, after it returns, so
  calls that overlap would need a scope each. component-ui runs one export call at a time.
- **Borrowed host resources of exports** can't be recorded by proxy-component's record mode,
  which is why its `lend.trace` is written by hand. component-ui records them.
- **Futures, streams and error-context** are supported by neither.
