// SPDX-License-Identifier: Apache-2.0
// What portable/clause.mjs and portable/council.mjs take from Node.js as globals, for the page: a process that has no arguments, and a
// Buffer that only turns text into UTF-8 and back. Loaded before the modules; nothing here leaves the page.
(() => {
  const enc = new TextEncoder(), dec = new TextDecoder("utf-8", { fatal: false, ignoreBOM: true });
  class Buffer extends Uint8Array {
    static from(x, how) {
      if (typeof x === "string") {
        if (how === "base64") { const s = atob(x), b = new Buffer(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
        const u = enc.encode(x), b = new Buffer(u.length); b.set(u); return b;
      }
      const b = new Buffer(x.length); b.set(x); return b;
    }
    static concat(list) { const b = new Buffer(list.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of list) { b.set(x, at); at += x.length; } return b; }
    static byteLength(s) { return enc.encode(String(s)).length; }
    static alloc(n) { return new Buffer(n); }
    toString(how) { if (how && how !== "utf8" && how !== "utf-8") throw new Error("only UTF-8 here"); return dec.decode(this); }
    equals(o) { return o.length === this.length && this.every((v, i) => v === o[i]); }
  }
  globalThis.Buffer = Buffer;
  globalThis.process = { argv: [], env: {}, version: "a browser", versions: {}, platform: "browser", arch: "", stderr: { isTTY: false }, stdin: null, execPath: "", exit() {} };
})();
