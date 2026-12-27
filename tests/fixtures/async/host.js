// Both calls must be pending before either can finish. Resolve the second
// first in the same turn so the guest has two ready waitables to choose from.
const pending = [];
export function get(x) {
  return new Promise(resolve => {
    pending.push(() => resolve(x * 10));
    if (pending.length === 2) setTimeout(() => pending.reverse().forEach(reply => reply()), 0);
  });
}
