# proxy-run

The [CLI tests](../../node/cli.test.ts) check synchronous recordings from
[proxy-component at a3adcea](https://github.com/chenyan2002/proxy-component/tree/a3adcea).

- `guest.wasm` comes from `tests/fixtures/proxy-run/guest`, built with
  `cargo build --manifest-path tests/fixtures/proxy-run/guest/Cargo.toml --target wasm32-wasip2 --release`.
- `lend.txt` and `record.txt` supply the calls and mock answers. The tests compare each
  new recording with the corresponding `.trace` file, ignoring the run-specific clock.
- `lend.trace` is the hand-written `tests/fixtures/proxy-run/lend.trace`. The guest borrows
  a host counter. WAVE omits the optional `none` field when writing the recording again.
- `record.trace` contains the JSON lines of `crates/trace/samples/resources.trace` with the
  five observations for `end(#session-3)` removed. Subsequent task and subtask numbers
  shift down by one. The original timestamps are preserved. In `end`, the guest drops
  its own session. Its destructor calls `test:log/sink.write` from a JavaScript frame,
  which traps in jco 1.44 with `trying to suspend JS frames`. Explicit host drops that
  run destructors with imports are covered.
