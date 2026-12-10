// Run the JavaScript checker of raw TDX evidence (js/yoriai_tdx.js, WITNESS.md section 13) against
// vectors/tdx-evidence-v1.json, with the roots and collateral of vectors/tdx-collateral-v1.json, and the P-256 answers
// of its member ecdsa_p256. Throwaway test keys and roots only, apart from Intel's root.
import { verifyQuote, verifyEvidence, ecdsaP256Verify, sha256 } from "../js/yoriai_tdx.js";
import { load } from "./tdx_shared_js.mjs";

const b64 = (s) => Uint8Array.from(Buffer.from(s, "base64"));
const hexb = (s) => Uint8Array.from(Buffer.from(s, "hex"));
const big = (b) => BigInt("0x" + (Buffer.from(b).toString("hex") || "0"));
const FACTS = ["fmspc", "tcb_status", "qe_tcb_status", "tdx_module_tcb_status", "kernel_cmdline"];

export async function run() {
  const { doc: v, shared } = load("tdx-evidence-v1.json");
  let total = 0;
  const bad = [];
  for (const c of v.cases) {
    total++;
    const root = b64(shared.roots[c.root].der_b64);
    const col = shared.collaterals[c.collateral];
    const accept = c.accept ?? ["UpToDate"];
    const r = c.kind === "quote"
      ? verifyQuote(b64(c.quote), col, root, c.now, accept, c.report_data ? hexb(c.report_data) : null)
      : verifyEvidence(c.evidence, col, root, c.now, c.expected_nonces ?? null, c.expected_image_digest ?? null, accept, c.reference ?? null);
    const got = JSON.stringify({ ok: r.ok, reasons: r.reasons });
    const want = JSON.stringify({ ok: c.want.ok, reasons: c.want.reasons });
    const fgot = JSON.stringify(FACTS.map((k) => r.facts[k] ?? null).concat([r.facts.container?.image_digest ?? null]));
    const fwant = JSON.stringify(FACTS.map((k) => c.want.facts?.[k] ?? null).concat([c.want.facts?.container?.image_digest ?? null]));
    if (got !== want || fgot !== fwant) bad.push(c.name);
  }
  v.ecdsa_p256.forEach((x, k) => {
    total++;
    const p = hexb(x.pub); const s = hexb(x.sig);
    if (ecdsaP256Verify(big(p.subarray(0, 32)), big(p.subarray(32)), sha256(hexb(x.msg)), big(s.subarray(0, 32)), big(s.subarray(32))) !== x.want) bad.push("ecdsa " + k);
  });
  return [total, bad];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [n, b] = await run();
  console.log(`javascript tdx: ${n - b.length} of ${n} vectors match`);
  process.exit(b.length ? 1 : 0);
}
