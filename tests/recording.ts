import assert from 'node:assert/strict';

// A replay has its own clock. Compare the observations and validate timing
// separately, including gaps shared by multiple overlapping calls.
export function observations(text: string, timed = true) {
  let last = 0;
  return text.trim().split('\n').map(line => {
    const { at, overhead, called_at, returned_at, ...event } = JSON.parse(line);
    if (timed) {
      assert.ok(Number.isSafeInteger(at) && at >= last, line);
      assert.ok(Number.isSafeInteger(overhead) && overhead >= 0 && overhead <= at - last, line);
      if (called_at !== undefined || returned_at !== undefined) {
        assert.ok(0 <= called_at && called_at <= returned_at && returned_at <= at, line);
      }
      last = at;
    }
    // A hand-written trace may omit the result of a void import.
    if (event.Ret) event.Ret.ret ??= null;
    return event;
  });
}
