// SPDX-License-Identifier: Apache-2.0
// node:fs for the page: files kept in this page's memory only. The page puts the files it was given into it, and the modules read and
// write there as they would on a disk. Nothing is written anywhere else.
const files = new Map(), dirs = new Set(["/"]);
const key = (p) => (p instanceof URL ? decodeURIComponent(p.pathname) : String(p));
const bytes = (v) => (typeof v === "string" ? Buffer.from(v, "utf8") : Buffer.from(v));
export const put = (p, v) => files.set(key(p), bytes(v));
export const take = (p) => files.get(key(p));
export const forget = () => { files.clear(); };
const missing = (p) => Object.assign(new Error(`ENOENT: no such file or directory, open '${key(p)}'`), { code: "ENOENT" });
export function readFileSync(p, how) { const b = files.get(key(p)); if (!b) throw missing(p); return how === "utf8" || how?.encoding === "utf8" ? b.toString("utf8") : Buffer.from(b); }
export function writeFileSync(p, v) { files.set(key(p), bytes(v)); }
export function appendFileSync(p, v) { const b = files.get(key(p)) ?? Buffer.from(""); files.set(key(p), Buffer.concat([b, bytes(v)])); }
export function existsSync(p) { return files.has(key(p)) || dirs.has(key(p)); }
export function mkdirSync(p) { dirs.add(key(p)); }
let n = 0;
export function mkdtempSync(prefix) { const d = `${key(prefix)}${++n}`; dirs.add(d); return d; }
export function rmSync(p) { const k = key(p); files.delete(k); dirs.delete(k); for (const f of [...files.keys()]) if (f.startsWith(k + "/")) files.delete(f); }
export function statSync(p) { const b = files.get(key(p)); if (!b) throw missing(p); return { size: b.length }; }
const no = (what) => () => { throw new Error(`${what} is not done in a browser`); };
export const openSync = no("opening a file"), readSync = no("reading a file in parts"), closeSync = no("closing a file");
