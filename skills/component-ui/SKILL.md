---
name: component-ui
description: Run and debug a WebAssembly component (.wasm, component model / WIT) without its host. Calls its exports and records and replays its imports in JSONL, with mocks for host resources, so you can see what the guest does, reproduce a bug, or test a subcomponent before composing it with wac. Use when a component's host isn't available, or to check what a component calls and how it reacts to what its imports return.
---

# Debugging a WebAssembly component with component-ui

Run a component on its own, provide mock import results and save the observations
as JSON Lines. Resume a partial recording to supply the next answer or replay a
completed recording to check a rebuilt component.

## Setup

```sh
component-ui --help
```

If the command isn't found, build it from a checkout of component-ui (it needs Node 23 or later,
and restarts itself with `--experimental-wasm-jspi` where Node needs that flag):

```sh
npm install && npm run build:cli && npm link
```

## The loop

1. **Inspect the component.** Run `component-ui inspect app.wasm` to see the
   exports, host resources, mocked imports and named types.

2. **Record a call.** Write each call in single quotes as shown in the output.
   Multiple calls share one instance.

   ```sh
   component-ui call app.wasm 'new exports/x(5)' 'exports.test-imports()' --trace run.jsonl
   ```

3. **Fill the next JSONL hole.** Exit code 2 means an import needs an answer.
   Read the CLI context first. It shows the parent export, recent calls, the
   expected type, relevant type definitions, resource origins, holders and
   available instances. The stop message identifies the file and one-based
   line. Use `--all` for more context.

   Edit only the indicated `Call` line. Replace its top-level `"answer":"?"`
   with a JSON string containing a WAVE result. For a call to
   `imports/y.get-a(#borrow-y-1)` expecting `s32`, use `"answer":"10"`.
   A WAVE string result needs escaped quotes, as in `"answer":"\"hello\""`.
   Preserve all other fields, timestamps, labels and line order. Do not add
   a `Ret` or guess which wait or callback will deliver a pending result.

   ```sh
   component-ui call app.wasm --resume run.jsonl
   ```

   This updates `run.jsonl` in place with the observations the guest actually
   produced. Repeat at the next stop. To save the new run separately, add
   `--trace branch.jsonl`. When WIT alone leaves the expected
   behavior unclear, consult the host contract before choosing a value.
   `--defaults happy` supplies obvious answers such as `ok` and fresh mocks.
   Use `--defaults none` to ask for every result. An explicit hole stays
   unanswered until a value is supplied.

4. **Verify the recording.** Run `component-ui replay app.wasm run.jsonl`
   on a complete trace. This starts a fresh instance, replays host actions
   and checks observations. A mismatch reports the relevant source line.
   To update a trace after the guest changes, use
   `component-ui replay app.wasm run.jsonl --relaxed --trace branch.jsonl`.
   This reuses answers in order per object. Supply missing import results
   with `--answer` or use the browser for manual stream and future actions.
   Verify the new branch with strict replay.

5. **Explore a different result.** Use `--resume run.jsonl --through N` with
   the inclusive, one-based JSONL line immediately before the old result.
   Supply the new `--answer` and add `--trace branch.jsonl` to preserve the
   original suffix. Otherwise the resumed run replaces it.
   In the browser, fill the hole directly in the JSONL tab and select Continue.

## Reading a run

- `› call` lines are your calls, `↳ import(…)` the imports the guest made during them, `= value`
  results, and `! error` failures. `(JSONL:7)` or `(default)` says where an answer came from;
  `(javascript)` and `(wasi)` mark the answers of `--imports` and of the WASI shim, which ran.
- `[stdout]` and `[stderr]` lines are the guest's output. A panic or failed assertion shows there,
  with the guest's source file and line, e.g. `panicked at src/lib.rs:27:15: index out of bounds`,
  or `Assertion failed: …get_a(borrowed_y) == 20`. It is often how you learn what the guest
  expected, so a wrong answer is a way to find the right one.
- A trap lists the guest's stack under its `!` line, innermost first, e.g.
  `at kv_store_component.wasm: …Entry::dtor`, then `at kv_test….wasm: kv_test::write_entry`. Its
  frames name the components a composed one is built from. A run of the same frame shows once,
  with a count, e.g. a recursion's `at app.wasm: app::recurse  (×200)`; the engine keeps at most
  200 frames, so a stack overflow's outer frames, e.g. the export's, are lost.
- **A guest panic right after one of your answers may be your answer breaking the host's
  contract, not a bug in the guest.** E.g. a host API that returns NUL-terminated strings; read
  the guest's message and the import's documentation before blaming the guest.

## Ask for the WIT with its comments

The WIT that `inspect` shows comes from the component itself, which keeps the types but usually
not the WIT's doc comments. Those often say what the types can't: how a string is encoded, what a
cursor means, what `none` stands for, which errors to expect. Without them, answers to such
imports are guesses. So before answering imports whose meaning isn't clear from their names and
types, ask the user for the original WIT files of the imported interfaces, with their comments,
or the host's documentation, and answer by them.

## Writing calls and values

Values are [WAVE](https://github.com/bytecodealliance/wasm-tools/tree/main/crates/wasm-wave):

| type | value |
|---|---|
| bool, numbers, char | `true`, `-3`, `1.5`, `nan`, `inf`, `'x'` |
| string | `"a \"q\"\n\u{1F44B}"` |
| `list<u8>` | `[77, 73, 83, 83, 0]`, or `b"MISS\x00"`: ASCII, `\xNN` for other bytes; shown so when at least 90% is text |
| list, tuple | `[1, 2]`, `(1, "a")` |
| record | `{x: 1, label: some("a")}`; fields that are `none` may be left out |
| option | `some(1)`, `none` |
| result | `ok`, `ok(1)`, `err("x")` |
| variant, enum | `case`, `case(payload)`; a case named like a keyword takes `%`, e.g. `%none` |
| flags | `{read, write}`, `{}` |
| handle | `#x-1` an instance you own, `#borrow-x-1` borrowed; where the host passes a new host resource, a label no live instance has, e.g. `#y-5` or `#req`, is a new mock |

**Misspelled record field names are ignored, not rejected**: `{x: 1, lable: some("a")}` reads as
`{x: 1}`, with `label` none. Check field names against `inspect`.

Calls are written as the output shows them, with the interface's version:

| call | written |
|---|---|
| function | `docs:calc/calculate@0.1.0.eval(add, 1, 2)`; at the world level just `eval(…)` |
| constructor | `new exports/x(5)` |
| static | `exports/x.add(#x-1, 2)` |
| method | `exports/x.get-a(#borrow-x-1)`: the instance comes first |
| drop | `drop #x-1`, which runs the resource's destructor |

Instances are labelled with the resource's name and a number counted across all resources and
never reused, e.g. `#x-1`, then `#y-2`. An owned handle moves the instance
into the call, after which it's gone; pass `#borrow-…` where the function borrows. To pass an
export a host resource, e.g. an incoming request to an HTTP handler, write a label of your own for
a new mock, e.g. `#req`, or create one first with the resource's constructor or static functions,
which `inspect` lists under host resources, e.g. `fastly:compute/http-req/request@0.1.0.new()`.
Each label is one resource: `handle(#req, #req)` is an error.

## Recordings and options

- `--trace run.jsonl` saves observations including pending calls. Each `Export`
  pairs with its task's `ExportRet`. A `Call` receives a `Ret` or a subtask
  delivery through a wait, poll or callback. `HostRead` and `HostWrite` can
  have later `HostDone` events. Timestamps are in nanoseconds.
- `replay` verifies the entire recording. `call --resume` checks the supplied
  prefix and continues in the same instance with mock imports. You can append
  new calls. Both commands disable the WASI shim and JavaScript imports.
- For a fresh run, `--imports pkg=module.js` implements a package in JavaScript.
  Use `component-ui template app.wasm pkg` to see its expected shape. The WASI
  shim is enabled by default. `--no-wasi-shim` mocks WASI too.
- `--all` prints the entire run. `--from JSONL:12` prints from the import
  whose answer was delivered on line 12.
- Imports during instantiation are outside the JSONL recording. Instantiation
  and destructors require synchronous answers. Supply any needed answers in
  advance with `--answer` on a fresh call.
- In the browser, use the resource table for interactive stream and future
  actions. The CLI can replay recorded reads, writes and drops.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | All calls completed or the full replay verified |
| 1 | Invalid input, missing export or replay divergence |
| 2 | An import needs an answer |
| 3 | A live call failed, for example due to a guest trap |
