// SPDX-License-Identifier: Apache-2.0
// node:path for the page, for paths that begin with / (POSIX).
const tidy = (p) => { const out = []; for (const s of p.split("/")) { if (s === "" || s === ".") continue; if (s === "..") out.pop(); else out.push(s); } return "/" + out.join("/"); };
export const join = (...p) => tidy(p.join("/")), resolve = (...p) => tidy(p.reduce((a, b) => (String(b).startsWith("/") ? b : a + "/" + b), "/")), dirname = (p) => tidy(String(p) + "/..");
