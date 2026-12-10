"""Reads a vector file that refers to tdx-collateral-v1.json and to its own blobs (vectors made for the enclave checkers).
A value {"blob": "<sha256>"} stands for the string kept once under "blobs" with that SHA-256; a policy's intel part
{"root_ref": name, "collateral_ref": name} stands for the root and the collateral of that name in the shared file."""
import hashlib, json, os

HERE = os.path.dirname(os.path.abspath(__file__))


def _resolve(o, blobs):
    if isinstance(o, dict):
        if set(o) == {"blob"}:
            s = blobs[o["blob"]]
            if hashlib.sha256(s.encode("utf-8")).hexdigest() != o["blob"]:
                raise ValueError("a blob does not hash to its name")
            return s
        return {k: _resolve(v, blobs) for k, v in o.items()}
    if isinstance(o, list):
        return [_resolve(v, blobs) for v in o]
    return o


def load(name):
    """The vector file `name` with its blobs put back, and the shared roots and collateral."""
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        doc = json.load(f)
    with open(os.path.join(HERE, doc["shared"]), encoding="utf-8") as f:
        shared = json.load(f)
    blobs = doc.pop("blobs", {})
    doc = _resolve(doc, blobs)
    intel = (doc.get("policy") or {}).get("intel")
    if isinstance(intel, dict) and "root_ref" in intel:
        doc["policy"]["intel"] = {"root_der_b64": shared["roots"][intel["root_ref"]]["der_b64"],
                                  "collateral": shared["collaterals"][intel["collateral_ref"]]}
    return doc, shared
