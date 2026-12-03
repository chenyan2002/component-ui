// The host resource `y` that public/resource.wasm imports, implemented in JavaScript: for the
// CLI's `--imports imports=tests/fixtures/y.js`, and the UI's dialog.
export class Y {
  constructor(a) { this.a = a; }
  getA() { return this.a; }
  setA(a) { this.a = a; }
  static add(y, a) { return new Y(y.a + a); }
}
