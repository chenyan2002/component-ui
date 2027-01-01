# Component UI

A browser-based explorer for [WebAssembly components](https://component-model.bytecodealliance.org/).
You can run and debug a Wasm component in the browser without its host.
Imports are mocked by your input, so you can see how the guest reacts to what its imports return, reproduce a bug, or
test a subcomponent before composing it with `wac`.

**Live demo:** https://chenyan2002.github.io/component-ui/

## Features

- **UI widget from WIT types.** Each WIT type maps to a UI widget, so you can enter valid arguments structurally in the browser.
- **Mock imports interactively.** Any import that hasn't been implemented is mocked: when the
  guest calls it, the console prompts for its return value, and the guest waits for your answer. This includes methods of imported/host resources, which can also be passed to exports as mock arguments.
- **Resource table.** Tracks each resource instance during its lifetime, and reports various meta data
  about the instance: the owner, the holder, the history of the instance (which call creates it, who moves/drops the instance).
- **Deterministic replay.** Recordings can be saved locally and replayed in the [command line](#command-line).
  The recorded trace from [proxy-component](https://github.com/chenyan2002/proxy-component) can also be imported
  to replay in the browser.

## Browser support

Component UI requires [JavaScript Promise Integration (JSPI)](https://github.com/WebAssembly/js-promise-integration),
which lets the guest suspend while you answer/mock an import.

## Command line

The same engine runs without the UI, e.g. for an agent to debug a component. Calls are written
as the console shows them, with [WAVE](https://github.com/bytecodealliance/wasm-tools/tree/main/crates/wasm-wave)
arguments. It needs a JSPI-capable Node.
Run `--help` to list its options.

```sh
npm run build:cli
node dist-cli/component-ui.mjs inspect public/resource.wasm
node dist-cli/component-ui.mjs call public/resource.wasm 'new exports/x(5)' 'exports.test-imports()' --trace run.jsonl
```

`--trace run.jsonl` writes [proxy-component](https://github.com/chenyan2002/proxy-component)'s JSON Lines.
If a mock needs input, replace `"answer":"?"` with a WAVE result string and run
`component-ui call public/resource.wasm --resume run.jsonl` to continue in place.
Use `component-ui replay public/resource.wasm run.jsonl` to verify a complete recording.

### As a skill for agents

[`skills/component-ui`](skills/component-ui/SKILL.md) teaches an agent, e.g. Claude Code, to debug
components with the CLI. To use it in any project, put the CLI on the `PATH`, and the skill where
the agent finds skills, e.g. for Claude Code:

```sh
npm run build:cli && npm link
ln -s "$PWD/skills/component-ui" ~/.claude/skills/component-ui
```

## How it works

1. **WIT → type AST.** [`crates/bindgen`](crates/bindgen) is a Rust component built on
   `wit-parser` and `wit-component`. It decodes the component's WIT and emits JavaScript that
   builds a type description (see [`src/wit.ts`](src/wit.ts)) of its imports and exports. It
   also reads and writes values in WAVE, with proxy-component's fork of `wasm-wave`.
2. **Transpile.** The [loader](src/loader.ts) runs the [ABI rewriter](src/abi-instrument.ts) on every component
   and passes the result to [jco](https://github.com/bytecodealliance/jco).
   Components without hook sites keep their original bytes. The original WIT
   determines what you see in the UI.
3. **Instantiate.** Each guest gets its own ABI session, pair bindings
   and waitable sets. The Preview 2 shim supplies WASI 0.2 unless turned off.
   WASI 0.3 imports keep their versions and use JavaScript or [mocks](src/dialog.ts).
4. **Render.** The UI is built with [Lit](https://lit.dev/) and
   [Web Awesome](https://webawesome.com/), and is essentially an interpreter over WIT types.

## Development

```sh
npm install
npm run dev        # start the Vite dev server
npm run typecheck  # type-check the app and the tests
npm run build      # type-check and build into dist/
npm run preview    # serve the production build
```

### Tests

End-to-end tests use [Playwright](https://playwright.dev/) against the production build:

```sh
npx playwright install chromium
npm test
```

The [Node tests](tests/node) cover the CLI, shared engine and ABI runtime.
They need Node with JSPI and use Cargo to fetch fixtures from the pinned
proxy-component revision. The Node and browser suites share the
[async guest fixtures](tests/fixtures/async).

```sh
npm run test:node
```

### Regenerating bindings

The browser and CLI use the generated files checked into [`src/obj`](src/obj).
One [Rust component](crates/bindgen/README.md) provides WIT decoding, WAVE,
resource labels, ABI instrumentation and trace handling. After changing its
Rust code, WIT or dependencies, regenerate the bindings with stable Rust and
jco. The build syncs the WIT types from the pinned proxy-component checkout.

```sh
rustup target add wasm32-wasip2
npm run build:bindgen
```

## Known limitations

- P3 execution supports async functions, callbacks and suspended waits. The
  current trace pane and CLI replay commands still use the existing call log.
  P3 schedule editing and interactive stream and future controls are pending.
  Provide live streams and futures from JavaScript. Error contexts are opaque.
- A real host object's method that receives a mock argument isn't routed to a prompt, so it may still fail in the host code.
- Calls are shown with their versioned interface, e.g. `wasi:http/types/fields@0.2.3.from-list(…)`,
  but the version isn't always the one the guest imported:
  - Semver-compatible versions of an interface (e.g., `wasi:io/streams@0.2.0` and `@0.2.3`) are
    merged into the newest one, so calls through either show as `@0.2.3`.
  - jco may merge other incompatible interfaces into one unversioned import.
    The loader rejects an ambiguous import before instantiation.
    WASI 0.3 interfaces keep their versioned specifiers.
- Component instantiation and resource destructor cannot be made asynchronous. This means, in browser,
  we can't mock import calls inside these two places. We either need a JS stub for these imports or provide
  the response via the answer file. CLI doesn't have this restriction, as the responses are given from the file.
- The CLI's exit code doesn't reflect a guest calling `wasi:cli/exit`; the call shows the error
  the shim throws. Exiting with the guest's status is future work.
- The WIT shown, in the UI and by the CLI, is the one embedded in the component, which keeps the
  types but usually not the doc comments of the original WIT.
  Answering such imports well needs the original WIT files or the host's documentation;
  the skill tells agents to ask for them.
- While a call is waiting on an import, other calls are disabled, since the component instance
  can't be re-entered.
- Instances are labelled as proxy-component labels them, not by handle index: the resource's
  name and a number counted across all resources and never reused, e.g. `#x-1`, then `#y-2`.

## Acknowledgement

This work is inspired by [Candid UI](https://github.com/dfinity/candid/tree/master/tools/ui) and [proxy-component](https://github.com/chenyan2002/proxy-component), with significant help from Claude.
