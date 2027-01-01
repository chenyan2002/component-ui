# Component UI bindings

The [bindgen world](wit/bindgen.wit) exposes WIT decoding, symbol demangling,
[WAVE](wit/wave.wit), [resource rules](wit/gamma.wit), [trace inspection](wit/trace.wit)
and [ABI instrumentation and sessions](wit/abi.wit) in one component.
[The app and CLI](../../src/bindgen.ts) compile its core modules once. A shared
instance handles stateless operations. Each guest gets a fresh instance with
its own memory and live jco pair lookup.

## Shared definitions

[Cargo.toml](Cargo.toml) pins the rewriter, runtime, label rules and trace
reader to the same revision of [proxy-component](https://github.com/chenyan2002/proxy-component/tree/p3-v2).
Run `npm run build:bindgen` at the repository root to sync [wit/deps](wit/deps)
from Cargo's checkout, then build and transpile the component into [src/obj](../../src/obj).
The tests check that both WIT files match the checkout.

- `proxy:util/gamma-types` defines resource ownership, senders and elaborated
  handles. `proxy:recorder/types@0.1.0` defines trace sides, effects and copy results.
  [wit-bindgen](src/lib.rs) maps these directly to `gamma::types` and `trace::types`.
- The local session methods return recoverable errors for invalid user input.
  They access the same Γ as the ABI hooks. Each label prefix has its own
  counter, so the first resources named `x` and `y` are `#x-1` and `#y-1`.
- Open the export task before relating its arguments. Pass its ID to `relate`
  for lends. `exportRet` releases only that task's lends. Use `checkFree` for
  form validation. `elab` reserves a new label until the object is attached.

The [default loader](index.mjs) resolves Wasm files next to the generated JS.
Bundlers can pass `getCoreModule(name)` to `createBindgen`.

## Inspect a recording

```js
import { createBindgen } from './crates/bindgen/index.mjs';

const { trace: { inspect, Cursor } } = await createBindgen();
const { observations, skipped } = inspect(text);
for (const row of observations) {
  console.log(row.number, row.sourceLine, row.display, row.causal, row.stability);
}
```

`display` uses Rust's `Display` implementation. Observation numbers and
predecessors start at one. `sourceLine` counts physical lines, including
those reported in `skipped`. Keep `text` for repairs and `row.raw` for lossless
reordering. The timing fields `at`, `overhead`, `calledAt` and `returnedAt` are
optional `bigint` values in nanoseconds.

`trace::analyze` supplies two disjoint predecessor lists. The cursor uses
`causal`. The union of `causal` and `stability` gives the conservative order
for preserving guest observations. `effects` preserves the typed resource and
pair effects in source order. The inspector exposes three facts derived from
the line.

| Field | Meaning |
| --- | --- |
| `pair` | The exact pair used by this operation. A raw handle leaves this undefined even with one candidate. |
| `handoffs` | Pairs transferred in a value. A host write transfers only the accepted items at completion. |
| `pairs` | Additional pair chains for replay ordering, including candidates for unresolved operations. |

`Cursor.parse(text)` and `Session.replay` reject malformed nonblank lines.
The cursor's `next()`, `nextOf(side)` and `pending()` return JSON strings or
`undefined`. Only a successful `push(json)` consumes an observation. Independent
host operations can move across guest observations. `finish()` checks that
every observation was consumed. Dispose cursors and sessions with
`resource[Symbol.dispose]()` in a `finally` block.

## Run a guest

```js
const { abi: { prepare, Session } } = await createBindgen({ pairId });
const { component, sites } = prepare(originalBytes);
const session = Session.recordRun(sites, true);
try {
  const hooks = {
    before: session.before.bind(session),
    after: session.after.bind(session),
    event: session.event.bind(session),
  };
  // The caller supplies the jco loader and the guest's WIT imports.
  const guest = await loadGuest(component, { 'proxy:abi/hooks': hooks });
  const task = session.openExport();
  session.startExport(task, 'm.run', ['1']);
  const value = await guest.run(1);
  session.exportRet(task, String(value));
  console.log(session.finish());
} finally {
  session[Symbol.dispose]();
}
```

The example assumes a numeric argument and return. Pass WAVE strings at WIT
boundaries. Walk the transferred value in WIT order, calling `relate` for
resources and `relateReader(label, sender)` for stream and future readers.
The recorder saves both kinds of effects until result delivery. For host writes,
relate only the accepted prefix immediately before `hostDone`. `openPair` and
`moveReader` update live locations independently of this walk.

For replay, use `Session.replay(sites, true, text)` and a fresh
guest. Each session owns its labels, calls, pair bindings and cursor.
`session.call(method, args)` returns the subtask ID. The scheduler follows
the call to its delivery and reads the inspected observation’s `returnValue`.
This covers immediate returns, waitable deliveries and a cancellation
that arrives after the subtask returned. A void return has no value.

By default, `replay` and `replayPrefix` enforce JSONL order across independent chains.
The session checks the side of the first unconsumed event before the cursor
validates the event and its dependencies. `nextScheduled()` returns that
event’s one-based observation number, or `undefined` when the cursor has
no work left, has been released or the session has failed. Use the
observation’s `sourceLine` for diagnostics in files containing blank lines.
The first failed hook stops the session. `snapshot()` retains the accepted JSONL
prefix. `divergentEvent()` returns the actual event rejected by replay, if
any. The UI appends it to the displayed trace. `finish()` also checks for
unfinished calls and export tasks.

Call `relaxReplay()` before running the guest to allow independent chains
to advance in a different order and record changed import arguments, guest
drop labels and export results. If an event no longer matches the cursor,
the session switches to live recording with its existing bindings.
`releaseSchedule()` lets the scheduler make the same switch when it cannot
make progress. `replayState()` distinguishes three states.

| State | Scheduling |
| --- | --- |
| `checking` | The cursor checks the recording, including any independent operations that run ahead. |
| `live` | Recording a new run or continuing after a successfully checked prefix or completed replay. |
| `released` | Relaxed replay builds per-object queues from the outstanding observations. `nextOnObject(label)` gives the next number on that chain. A changed operation ends reuse on that chain. |

- Wrap a guest resource destructor in `startResourceDrop(handle)` and
  `endResourceDrop()` so the runtime can attribute its imports to the drop.
- Forward imports through `call` and `ret`. The host decides when to deliver each result.
  The runtime checks the guest's actual observations. The [replay tests](../../tests/node/replay.test.ts)
  exercise both immediate and suspended waits.
- With pair tracking enabled, `pairId(instance, handle)` must look up the
  live stream or future in the current jco store. Create a runtime per independent
  store. Bind each fresh pair with `openPair`. For host-created streams or futures,
  pass through the label from `hostLabel` as in the [ABI store](../../src/abi-instrument.ts).
  Labels such as `#stream-1` appear in the recording. The pair ID stays local.
- Keep pair tracking enabled for proxy recordings. Replay associates a raw
  handle such as `@0:1` with the live pair at a matching blocked copy.
  `nextDelivery()` identifies the recorded set and uses that label until
  delivery or successful cancellation. Guided replay checks both names
  before consuming an event.
  The snapshot names the recovered pairs. Pass `false` only to compare raw
  handles directly, which requires matching guest handle allocation.

## Verification and scope

`npm run test:node` compares every upstream sample against its formatted
lines and predecessor sets, then exercises the WIT resources. Run `npm test` to exercise
[callback exports and overlapping imports](../../tests/e2e/examples.spec.ts) in Chromium. The [app loader](../../src/loader.ts) uses the
[store](../../src/abi-instrument.ts) and [jco provider](../../src/abi-provider.ts) to run
every guest, including those without hook sites. Imports called during
instantiation appear only in the host call log because there is no export
task yet.

The internal `Driver.create` option `check` compares a live execution against
a trace. Set `guide` to choose among ready waitables
and `pairs` to resolve stream and future identities. This check still runs
the supplied imports. [Scheduled replay](../../src/trace-replay.ts) uses mocks.
`Session.replayPrefix` drops the cursor after the last accepted observation,
so the same instance can continue recording. `resume()` validates a complete
run before releasing the cursor. `finish()` also closes the session.

## Recording

Live recording uses a monotonic clock. The writer sets `at` and `overhead` in
nanoseconds on every observation. The latter counts work since the previous
stamp, including serialization of that line. Use `AbiStore.work` for synchronous
WAVE conversion and resource bookkeeping. End the span before invoking guest
or host code. Pass the host interval to `ret`. The proxy runtime carries it
to the observation that delivers a pending result.

During replay the writer copies all four optional timing fields from the
matching event on the cursor's chain. The clock stays paused until the cursor
is released. A continuation starts from the final input timestamp, or stays
untimed if the last event has no timestamp. The browser calls
`session.omitTiming()` on the first UI mock. This removes timing from the
live portion of the recording and preserves the replayed prefix.

The [import observer](../../src/import-observer.ts) forwards calls and guest
drops. The [host copy observer](../../src/host-copies.ts) uses jco's pair
objects to capture reads, writes, completions and explicit drops. Bind each
payload type when formatting its WAVE label. The CLI and browser use
`snapshot()` so an outstanding prompt does not prevent saving a recording.
