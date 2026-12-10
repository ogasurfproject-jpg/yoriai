// Reads a vector file that refers to tdx-collateral-v1.json and to its own blobs (vectors made for the enclave checkers).
// A value {"blob": "<sha256>"} stands for the string kept once under "blobs" with that SHA-256; a policy's intel part
// {"root_ref": name, "collateral_ref": name} stands for the root and the collateral of that name in the shared file.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const resolve = (o, blobs) => {
  if (Array.isArray(o)) return o.map((v) => resolve(v, blobs));
  if (o && typeof o === "object") {
    const keys = Object.keys(o);
    if (keys.length === 1 && keys[0] === "blob") {
      const s = blobs[o.blob];
      if (createHash("sha256").update(s, "utf8").digest("hex") !== o.blob) throw new Error("a blob does not hash to its name");
      return s;
    }
    return Object.fromEntries(keys.map((k) => [k, resolve(o[k], blobs)]));
  }
  return o;
};

export function load(name) {
  const doc0 = JSON.parse(readFileSync(new URL("./" + name, import.meta.url), "utf8"));
  const shared = JSON.parse(readFileSync(new URL("./" + doc0.shared, import.meta.url), "utf8"));
  const { blobs = {}, ...rest } = doc0;
  const doc = resolve(rest, blobs);
  const intel = doc.policy && doc.policy.intel;
  if (intel && intel.root_ref) doc.policy.intel = { root_der_b64: shared.roots[intel.root_ref].der_b64, collateral: shared.collaterals[intel.collateral_ref] };
  return { doc, shared };
}
