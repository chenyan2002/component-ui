# P3 runtime

This component exposes the proxy-component rewriter, trace reader and runtime
to Node and browsers. The [WIT interface](wit/runtime.wit) defines the API.
Run `npm run build:p3` at the repository root with Rust's `wasm32-wasip2`
target installed. The four path dependencies in [Cargo.toml](Cargo.toml)
use the sibling `../proxy-component` checkout on `p3-v2`, including the local
`trace::predecessors`, `abi_proxy::LocalGamma` and recording completion changes.

The build generates core Wasm, JS and TypeScript declarations in `target/js`.
Import [index.mjs](index.mjs) after building. The default loader resolves Wasm
files next to the generated JS. Bundlers can pass `getCoreModule(name)` to
`createRuntime` to load the modules from another URL.

## Inspect a recording

```js
import { createRuntime } from './crates/p3-runtime/index.mjs';

const { inspect, Cursor } = await createRuntime();
const { observations, skipped } = inspect(text);
for (const row of observations) {
  console.log(row.number, row.sourceLine, row.display, row.predecessors);
}
```

`display` uses Rust's `Display` implementation. Observation numbers and
predecessors start at one. `sourceLine` counts physical lines, including
those reported in `skipped`. Keep `text` for repairs and `row.raw` for lossless
reordering. The timing fields `at`, `overhead`, `calledAt` and `returnedAt` are
optional `bigint` values in nanoseconds.

`Cursor.parse(text)` and `Session.replay` reject malformed nonblank lines.
The cursor's `next()`, `nextOf(side)` and `pending()` return JSON strings or
`undefined`. Only a successful `push(json)` consumes an observation. Independent
host operations can move across guest observations. `finish()` checks that
every observation was consumed. Dispose cursors and sessions with
`resource[Symbol.dispose]()` in a `finally` block.

## Run a guest

```js
const { prepare, Session } = await createRuntime({ pairId });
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
  session.exportRet(task, String(value), []);
  console.log(session.finish());
} finally {
  session[Symbol.dispose]();
}
```

The example assumes a numeric argument and return. Pass WAVE strings at WIT
boundaries. For replay, use `Session.replay(sites, true, text)` and a fresh
guest. Each session owns its labels, calls, pair bindings and cursor. The
first failed hook stops the session. `snapshot()` retains the accepted JSONL
prefix. `finish()` also checks for unfinished calls and export tasks.

- Forward imports through `call` and `ret`. The former returns a subtask ID
  and an optional recorded result. The host decides when to deliver it.
  The runtime checks the guest's actual observations. The [race fixture](../../experiments/p3-jco/race.mjs)
  exercises both immediate and suspended wait paths.
- With pair tracking enabled, `pairId(instance, handle)` must look up the
  live endpoint in the current jco store. Create a runtime per independent
  store. Bind each fresh pair with `openPair`. For host-created endpoints,
  pass through the label from `hostLabel` as in [inputs.mjs](../../experiments/p3-jco/inputs.mjs).
  Labels such as `#stream-1` appear in the recording. The pair ID stays local.
- Pass `false` for traces that name stream and future endpoints by raw handles
  such as `@0:1`. If allocation changes, those traces can diverge before the
  first wait. The original trace lacks the mapping needed to recover pair IDs.

## Verification and scope

`npm run test:p3` compares every upstream sample against its formatted
lines and predecessor sets, then exercises the WIT resources. Run
`npm run probe:p3 -- --browser` for the [jco experiments](../../experiments/p3-jco/README.md)
in Node and Chromium. The fixtures supply the host forwarding and selection
policy. Automatic recorder clock sampling, general WIT forwarding, schedule
editing and app integration remain separate work.
