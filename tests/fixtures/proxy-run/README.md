# proxy-run

Copied from proxy-component's `tests/fixtures/proxy-run`, so that component-ui replays the traces
proxy-component writes, as they are (see `tests/node/cli.test.ts`).

- `guest.wasm` is its `guest/` crate, built with
  `cargo build --manifest-path tests/fixtures/proxy-run/guest/Cargo.toml --target wasm32-wasip2 --release`.
- `lend.trace` is its `lend.trace`, written by hand: `run` borrows a host counter.
- `record.trace` is what `make test-fixture` records of the guest between its host and driver
  (`trace.out`), with the output line left out, and without the call to `end`, i.e. its
  `ExportArgs` and `ExportRet` and the three entries between them. In `end`, the guest drops its
  own session, whose destructor calls `test:log/sink.write`, and jco 1.40.0 makes that import
  suspend in JSPI mode, though jco calls the destructor from JavaScript, which can't be
  suspended: the guest traps with `trying to suspend JS frames`.
