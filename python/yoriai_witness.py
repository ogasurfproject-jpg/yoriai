#!/usr/bin/env python3
"""YORIAI witness, yoriai-witness-v1: checks that a model's reply came from the provider's own API.

A witness is a claim signed by an attestor that sat in the TLS connection between YORIAI and the
provider (Reclaim's attestor-core protocol). The attestor relayed the encrypted bytes, checked the
server's certificate and the handshake, then signed the request (the API key stays hidden from it)
and the whole response body. This file checks such a claim with the standard library only:
Keccak-256, secp256k1 public key recovery and the canonical JSON are written out below.

What a passing check means: an attestor whose address is pinned in witness/attestors.json signed that
the provider's server answered this request with this body. It does not mean the provider ran the
model it names; that is the provider's own statement, now carried with its own TLS answer. WITNESS.md.

A record whose context names a Bitcoin block (WITNESS.md, section 11) was signed after that block was
mined; --live asks two public block explorers whether the block at that height has that hash.

    python3 yoriai_witness.py check <witness.json> [--request request.json] [--attestors file] [--live]
    python3 yoriai_witness.py service <witness.json> [--attestors file]
        a record of a call to the measurement service itself (WITNESS.md, section 12): what yoriai-ai.com
        answered to that request, refusals included, and whether the reference measure gives the same answer
    python3 yoriai_witness.py selftest
"""

import json
import os
import re
import sys

WITNESS_VERSION = "yoriai-witness-v1"
BODY_REGEX = "\\r\\n\\r\\n(?<body>.*)$"
HERE = os.path.dirname(os.path.abspath(__file__))
ATTESTORS_FILE = os.path.join(HERE, "..", "witness", "attestors.json")

# Labels are compared trimmed and lower-cased; trimming removes the characters of yoriai-measure-v2 section 1,
# every character that Python's str.strip() or JavaScript's String.prototype.trim() removes.
TRIM_CHARS = ("\t\n\x0b\x0c\r\x1c\x1d\x1e\x1f \x85\xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
              "\u2028\u2029\u202f\u205f\u3000\ufeff")

# ---------------------------------------------------------------------------------------------
# Keccak-256 (the original Keccak padding, as Ethereum uses; not SHA3-256)
# ---------------------------------------------------------------------------------------------
_RC = [
    0x0000000000000001, 0x0000000000008082, 0x800000000000808A, 0x8000000080008000,
    0x000000000000808B, 0x0000000080000001, 0x8000000080008081, 0x8000000000008009,
    0x000000000000008A, 0x0000000000000088, 0x0000000080008009, 0x000000008000000A,
    0x000000008000808B, 0x800000000000008B, 0x8000000000008089, 0x8000000000008003,
    0x8000000000008002, 0x8000000000000080, 0x000000000000800A, 0x800000008000000A,
    0x8000000080008081, 0x8000000000008080, 0x0000000080000001, 0x8000000080008008,
]
_ROT = [0, 1, 62, 28, 27, 36, 44, 6, 55, 20, 3, 10, 43, 25, 39, 41, 45, 15, 21, 8, 18, 2, 61, 56, 14]
_M64 = (1 << 64) - 1


def _rotl(x, n):
    return ((x << n) | (x >> (64 - n))) & _M64 if n else x


def _keccak_f(s):
    for rnd in range(24):
        c = [s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20] for x in range(5)]
        for x in range(5):
            d = c[(x + 4) % 5] ^ _rotl(c[(x + 1) % 5], 1)
            for y in range(0, 25, 5):
                s[y + x] ^= d
        b = [0] * 25
        for x in range(5):
            for y in range(5):
                i = x + 5 * y
                b[y + 5 * ((2 * x + 3 * y) % 5)] = _rotl(s[i], _ROT[i])
        for y in range(0, 25, 5):
            for x in range(5):
                s[y + x] = b[y + x] ^ ((~b[y + (x + 1) % 5]) & _M64 & b[y + (x + 2) % 5])
        s[0] ^= _RC[rnd]


def keccak256(data):
    rate = 136
    padded = bytearray(data) + bytearray(rate - len(data) % rate)
    padded[len(data)] ^= 0x01
    padded[-1] ^= 0x80
    s = [0] * 25
    for off in range(0, len(padded), rate):
        for i in range(rate // 8):
            s[i] ^= int.from_bytes(padded[off + 8 * i: off + 8 * i + 8], "little")
        _keccak_f(s)
    return b"".join(s[i].to_bytes(8, "little") for i in range(4))


# ---------------------------------------------------------------------------------------------
# secp256k1: recover the signer's Ethereum address from a 65-byte signature
# ---------------------------------------------------------------------------------------------
_P = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEFFFFFC2F
_N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141
_G = (0x79BE667EF9DCBBAC55A06295CE870B07029BFCDB2DCE28D959F2815B16F81798,
      0x483ADA7726A3C4655DA4FBFC0E1108A8FD17B448A68554199C47D08FFB10D4B8)


def _j_double(p):
    x, y, z = p
    if z == 0 or y == 0:
        return (0, 1, 0)
    yy = y * y % _P
    s = 4 * x * yy % _P
    m = 3 * x * x % _P
    x3 = (m * m - 2 * s) % _P
    y3 = (m * (s - x3) - 8 * yy * yy) % _P
    return (x3, y3, 2 * y * z % _P)


def _j_add(p1, p2):
    if p1[2] == 0:
        return p2
    if p2[2] == 0:
        return p1
    x1, y1, z1 = p1
    x2, y2, z2 = p2
    z1z1, z2z2 = z1 * z1 % _P, z2 * z2 % _P
    u1, u2 = x1 * z2z2 % _P, x2 * z1z1 % _P
    s1, s2 = y1 * z2 * z2z2 % _P, y2 * z1 * z1z1 % _P
    if u1 == u2:
        return _j_double(p1) if s1 == s2 else (0, 1, 0)
    h, r = (u2 - u1) % _P, (s2 - s1) % _P
    hh = h * h % _P
    hhh = h * hh % _P
    x3 = (r * r - hhh - 2 * u1 * hh) % _P
    y3 = (r * (u1 * hh - x3) - s1 * hhh) % _P
    return (x3, y3, h * z1 * z2 % _P)


def _j_mul(p, k):
    r = (0, 1, 0)
    for bit in bin(k)[2:]:
        r = _j_double(r)
        if bit == "1":
            r = _j_add(r, p)
    return r


def _affine(p):
    x, y, z = p
    if z == 0:
        return None
    zi = pow(z, _P - 2, _P)
    return (x * zi * zi % _P, y * zi * zi * zi % _P)


def recover_address(digest, sig):
    if len(sig) != 65:
        raise ValueError("signature is not 65 bytes")
    r = int.from_bytes(sig[:32], "big")
    s = int.from_bytes(sig[32:64], "big")
    v = sig[64] - 27 if sig[64] >= 27 else sig[64]
    if v not in (0, 1):
        raise ValueError("signature v is not 27 or 28")
    if not (0 < r < _N and 0 < s < _N):
        raise ValueError("signature r or s out of range")
    alpha = (r * r * r + 7) % _P
    y = pow(alpha, (_P + 1) // 4, _P)
    if y * y % _P != alpha:
        raise ValueError("signature r is not on the curve")
    if (y & 1) != v:
        y = _P - y
    z = int.from_bytes(digest, "big") % _N
    ri = pow(r, _N - 2, _N)
    q = _affine(_j_add(_j_mul((r, y, 1), s * ri % _N), _j_mul((_G[0], _G[1], 1), (_N - z * ri % _N) % _N)))
    if q is None:
        raise ValueError("recovered point is at infinity")
    pub = q[0].to_bytes(32, "big") + q[1].to_bytes(32, "big")
    return "0x" + keccak256(pub)[12:].hex()


# ---------------------------------------------------------------------------------------------
# canonical JSON (RFC 8785, as the attestor uses for the claim context), the claim
# ---------------------------------------------------------------------------------------------
def _js_string(s):
    # JSON.stringify for a string: escapes only what it must, the rest stays as written
    out = ['"']
    for ch in s:
        o = ord(ch)
        if ch == '"':
            out.append('\\"')
        elif ch == "\\":
            out.append("\\\\")
        elif ch == "\b":
            out.append("\\b")
        elif ch == "\f":
            out.append("\\f")
        elif ch == "\n":
            out.append("\\n")
        elif ch == "\r":
            out.append("\\r")
        elif ch == "\t":
            out.append("\\t")
        elif o < 0x20 or 0xD800 <= o <= 0xDFFF:
            out.append("\\u%04x" % o)
        else:
            out.append(ch)
    out.append('"')
    return "".join(out)


def _utf16_key(k):
    return k.encode("utf-16-be")


def jcs(v):
    if v is None:
        return "null"
    if v is True:
        return "true"
    if v is False:
        return "false"
    if isinstance(v, str):
        return _js_string(v)
    if isinstance(v, int):
        if abs(v) > 2 ** 53 - 1:
            raise ValueError("context number is not a safe whole number")
        return str(v)
    if isinstance(v, float):
        if v.is_integer() and abs(v) <= 2 ** 53 - 1:
            return str(int(v))
        raise ValueError("context number is not a safe whole number")
    if isinstance(v, list):
        return "[" + ",".join(jcs(x) for x in v) + "]"
    if isinstance(v, dict):
        return "{" + ",".join(_js_string(k) + ":" + jcs(v[k]) for k in sorted(v, key=_utf16_key)) + "}"
    raise ValueError("context holds a value JSON cannot")


def claim_identifier(claim):
    ctx = jcs(json.loads(claim["context"])) if claim.get("context") else ""
    text = claim["provider"] + "\n" + claim["parameters"] + "\n" + ctx
    return "0x" + keccak256(text.encode("utf-8")).hex()


def claim_sign_data(claim):
    return "\n".join([claim["identifier"], str(claim["owner"]).lower(), str(claim["timestampS"]), str(claim["epoch"])])


def eip191_digest(text):
    data = text.encode("utf-8")
    return keccak256(b"\x19Ethereum Signed Message:\n" + str(len(data)).encode() + data)


# ---------------------------------------------------------------------------------------------
# the providers: where each one's API lives, and how YORIAI reads a reply (as election.py does)
# ---------------------------------------------------------------------------------------------
PROVIDER_URLS = {
    "anthropic": "https://api.anthropic.com/v1/messages",
    "openai": "https://api.openai.com/v1/chat/completions",
    "xai": "https://api.x.ai/v1/chat/completions",
    "mistral": "https://api.mistral.ai/v1/chat/completions",
    "deepseek": "https://api.deepseek.com/chat/completions",
    "gemini": "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
}
SECRET_HEADERS = ["x-api-key", "authorization", "x-goog-api-key", "cookie", "proxy-authorization"]


def match_endpoint(provider, url, endpoints=None):
    tpl = (endpoints or {}).get(provider) or PROVIDER_URLS.get(provider)
    if not tpl or not isinstance(url, str):
        return False, None
    if "{model}" not in tpl:
        return url == tpl, None
    a, b = tpl.split("{model}")
    m = re.match("^" + re.escape(a) + r"([A-Za-z0-9._-]+)" + re.escape(b) + "$", url)
    return (True, "models/" + m.group(1)) if m else (False, None)


def read_request(provider, url, body, endpoints=None):
    if provider == "anthropic":
        msgs = body.get("messages") or [{}]
        c = msgs[0].get("content") if isinstance(msgs[0], dict) else None
        return {"model": body.get("model"), "system": body.get("system"), "user": c if isinstance(c, str) else None}
    if provider == "gemini":
        sys_ = (((body.get("systemInstruction") or {}).get("parts") or [{}])[0] or {}).get("text")
        usr = ((((body.get("contents") or [{}])[0] or {}).get("parts") or [{}])[0] or {}).get("text")
        return {"model": match_endpoint("gemini", url, endpoints)[1], "system": sys_, "user": usr}
    msgs = body.get("messages") or []
    s = next((m for m in msgs if m.get("role") == "system"), None)
    u = next((m for m in msgs if m.get("role") == "user"), None)
    return {"model": body.get("model"), "system": s.get("content") if s else None, "user": u.get("content") if u else None}


def read_reply(provider, js):
    if provider == "anthropic":
        text = "".join(c.get("text", "") or "" for c in js.get("content", []) if isinstance(c, dict) and c.get("type") == "text")
        return {"text": text, "model": js.get("model"), "id": js.get("id")}
    if provider == "gemini":
        parts = []
        for c in (js.get("candidates") or [])[:1]:
            for p in ((c or {}).get("content") or {}).get("parts") or []:
                if not p.get("thought"):
                    parts.append(p.get("text", "") or "")
        return {"text": "".join(parts), "model": js.get("modelVersion"), "id": js.get("responseId")}
    try:
        text = js["choices"][0]["message"]["content"] or ""
    except Exception:
        text = ""
    return {"text": text, "model": js.get("model"), "id": js.get("id")}


# ---------------------------------------------------------------------------------------------
# the check
# ---------------------------------------------------------------------------------------------
def _uint(x):
    return isinstance(x, int) and not isinstance(x, bool) and 0 <= x <= 2 ** 53 - 1


_NO_BLOCK = object()


def after_block_of(w):
    """The Bitcoin block a record says the attestor signed it after (WITNESS.md, section 11): _NO_BLOCK when the
    context names none, None when it names one in the wrong shape, else {"height", "hash"}."""
    try:
        ctx = json.loads(w["claim"]["context"])
    except Exception:
        return _NO_BLOCK
    if not isinstance(ctx, dict) or "yoriai" not in ctx:
        return _NO_BLOCK
    y = ctx["yoriai"]
    ab = y.get("after_block") if isinstance(y, dict) else None
    if (not isinstance(ab, dict) or not _uint(ab.get("height")) or not isinstance(ab.get("hash"), str)
            or not re.fullmatch("[0-9a-f]{64}", ab["hash"])):
        return None
    return {"height": ab["height"], "hash": ab["hash"]}


def _attested_signer(w, c, ident, attestors, enclaves, add):
    """Check 3 (attestor signature) and, when the record carries an attestation, the enclave attestation of
    section 13: the address the signature recovers to, which holds when it is pinned in attestors or when the
    attestation places that key in one of the enclaves. Returns the address."""
    try:
        sig = bytes.fromhex(w["signature"][2:] if w["signature"].startswith("0x") else w["signature"])
        signer = recover_address(eip191_digest(claim_sign_data(dict(c, identifier=ident))), sig)
    except Exception:
        signer = None
    pinned = [a.lower() for a in attestors]
    has_att = "attestation" in w
    enc = None
    if has_att:
        if HERE not in sys.path:  # also under python -I, which leaves this file's folder off the path
            sys.path.insert(0, HERE)
        import yoriai_enclave as ye  # noqa: E402
        enc = ye.check_record_attestation(w["attestation"], signer, enclaves)
    attested = bool(enc and enc["ok"])
    if signer is None:
        why = "signature does not recover"
    elif signer in pinned:
        why = "signed by attestor " + signer
    elif attested:
        why = "signed by %s, a key the attestation places in a listed enclave" % signer
    else:
        why = "signed by %s, which is not a pinned attestor%s" % (signer, " and is not attested" if has_att else "")
    add("attestor signature", signer is not None and (signer in pinned or attested), why)
    if has_att:
        add("enclave attestation", attested, enc["why"])
    return signer


def _extracted_body(c):
    """The body the attestor extracted with the pattern of section 2, as the signed context holds it, or None."""
    try:
        b = json.loads(c["context"])["extractedParameters"]["body"]
    except Exception:
        return None
    return b if isinstance(b, str) else None


def check_witness(w, attestors=(), expect=None, endpoints=None, time=True, enclaves=()):
    """Returns {"checks": [(name, ok, why)], "reply", "request", "signer", "after_block"}; ok for all checks means
    it holds. after_block is _NO_BLOCK when the record names no block, None when it names one in the wrong shape."""
    checks = []
    out = {"checks": checks, "reply": None, "request": None, "signer": None, "after_block": _NO_BLOCK}

    def add(name, ok, why):
        checks.append((name, bool(ok), why))
        return bool(ok)

    c = w.get("claim") if isinstance(w, dict) else None
    ok_format = (isinstance(w, dict) and w.get("witness") == WITNESS_VERSION and isinstance(w.get("provider"), str)
                 and isinstance(c, dict) and all(isinstance(c.get(k), str) for k in ("provider", "parameters", "owner", "context", "identifier"))
                 and _uint(c.get("timestampS")) and _uint(c.get("epoch")) and isinstance(w.get("signature"), str))
    if not add("format", ok_format, WITNESS_VERSION if ok_format else "not a %s record" % WITNESS_VERSION):
        return out

    try:
        ident = claim_identifier(c)
    except Exception:
        ident = None
    same = ident == c["identifier"].lower()
    if not add("identifier", same, "hash of provider, parameters and context" if same else "claim identifier differs from the hash of its contents"):
        return out

    out["signer"] = _attested_signer(w, c, ident, attestors, enclaves, add)

    try:
        params = json.loads(c["parameters"])
        ok_params = isinstance(params, dict) and isinstance(params.get("url"), str) and isinstance(params.get("method"), str)
    except Exception:
        params, ok_params = None, False
    if not add("parameters", ok_params, "request parameters read" if ok_params else "parameters are not JSON"):
        return out

    prov, url = w["provider"], params["url"]
    ok_ep = match_endpoint(prov, url, endpoints)[0]
    add("endpoint", c["provider"] == "http" and ok_ep and params["method"] == "POST",
        "POST " + url if ok_ep else "%s is not the %s API" % (url, prov))

    leaked = [h for h in (k.lower() for k in (params.get("headers") or {})) if h in SECRET_HEADERS]
    add("no key in claim", not leaked, "public headers include " + ", ".join(leaked) if leaked else "the API key stayed hidden from the attestor")

    # the attestor lets hidden bytes stand only where the signed body has a {{slot}}; with none, it read the body whole
    whole_req = isinstance(params.get("body"), str) and "{{" not in params["body"] and not (params.get("paramValues") or {})
    add("whole request", whole_req, "the attestor read the whole request but the key" if whole_req else "part of the signed request was hidden from the attestor")

    rm = params.get("responseMatches") or []
    pattern = (len(rm) == 1 and rm[0].get("type") == "regex" and rm[0].get("value") == BODY_REGEX and not rm[0].get("invert")
               and len(params.get("responseRedactions") or []) == 0)
    signed_body = _extracted_body(c)
    whole = pattern and signed_body is not None and len(signed_body) > 0
    add("whole body", whole, "the attestor saw and signed the whole response body" if whole
        else "the attestor signed no body: the body it extracted is empty or missing" if pattern
        else "the claim covers only part of the response")

    try:
        body_text = json.loads(c["context"])["extractedParameters"]["body"]
        reply = read_reply(prov, json.loads(body_text))
        req = read_request(prov, url, json.loads(params["body"]), endpoints)
    except Exception:
        reply, req = None, None
    out["reply"], out["request"] = reply, req
    ok_reply = reply is not None and isinstance(reply.get("model"), str) and len(reply["model"]) > 0
    if not add("reply read", ok_reply, "model %s, %d characters" % (reply["model"], len(reply["text"])) if ok_reply
               else "the signed body is not a reply in the %s shape" % prov):
        return out

    if expect:
        got = {"provider": prov, "model": req["model"], "system": req["system"], "user": req["user"]}
        bad = [f for f in ("provider", "model", "system", "user") if f in expect and expect[f] != got[f]]
        add("request matches", not bad, "differs in " + ", ".join(bad) if bad else "the signed request is the one in the record")
        bad_r = []
        if "text" in expect and expect["text"] != reply["text"]:
            bad_r.append("text")
        if "reported_model" in expect and expect["reported_model"] != reply["model"]:
            bad_r.append("reported model")
        add("reply matches", not bad_r, "differs in " + ", ".join(bad_r) if bad_r else "the reply in the record is the signed one")
    if time:
        ab = after_block_of(w)
        out["after_block"] = ab
        if ab is not _NO_BLOCK:
            add("after block", ab is not None, "signed after Bitcoin block %d (%s)" % (ab["height"], ab["hash"]) if ab
                else "the context names a Bitcoin block in the wrong shape")
    return out


# ---------------------------------------------------------------------------------------------
# the service witnessed (WITNESS.md, section 12): what yoriai-ai.com itself answered, refusals included
# ---------------------------------------------------------------------------------------------
SERVICE_PROVIDER = "yoriai"
SERVICE_URL = "https://yoriai-ai.com/mcp"
SERVICE_TOOLS = ("measure_effective_voters", "measure_with_receipt")


def _jsonrpc_call(body):
    """The tool and arguments of a JSON-RPC tools/call request for one of SERVICE_TOOLS, or None."""
    if not isinstance(body, dict) or body.get("jsonrpc") != "2.0" or body.get("method") != "tools/call":
        return None
    p = body.get("params")
    if not isinstance(p, dict) or p.get("name") not in SERVICE_TOOLS or not isinstance(p.get("arguments"), dict):
        return None
    return {"id": body.get("id"), "tool": p["name"], "arguments": p["arguments"]}


def _jsonrpc_result(js, rid):
    """The structured answer of a JSON-RPC tools/call reply with the request's id: {"answer", "is_error", "text"}, or None."""
    if not isinstance(js, dict) or js.get("jsonrpc") != "2.0" or js.get("id") != rid or "id" not in js:
        return None
    r = js.get("result")
    if not isinstance(r, dict) or not isinstance(r.get("structuredContent"), dict):
        return None
    if "isError" in r and not isinstance(r["isError"], bool):
        return None
    content = r.get("content") if isinstance(r.get("content"), list) else []
    text = "".join(c.get("text", "") for c in content if isinstance(c, dict) and c.get("type") == "text" and isinstance(c.get("text"), str))
    return {"answer": r["structuredContent"], "is_error": r.get("isError") is True, "text": text}


def _service_measure():
    try:
        import yoriai_measure
        return yoriai_measure.measure
    except ImportError:
        return None


def _service_canonical(obj):
    """The canonical bytes of LOG.md section 1 (python/yoriai_log.py canonical), for comparing answers."""
    import yoriai_log
    return yoriai_log.canonical(obj)


def check_service_witness(w, attestors=(), endpoint=None, measure=None, time=True, enclaves=()):
    """Checks a record of a call to the measurement service itself (WITNESS.md, section 12): an attestor's signature
    over yoriai-ai.com's own TLS answer to a tools/call of measure_effective_voters or measure_with_receipt. Returns
    {"checks": [(name, ok, why)], "call", "reply", "finding", "signer", "after_block"}: call is {"id", "tool",
    "arguments"} as signed, reply {"answer", "is_error", "text"} as signed, and finding says what the service did:
    "answered as the specification answers", "refused as the specification refuses", "refused, where the
    specification answers" (a refusal outside the measure, such as a daily limit; not a failed check) or, failing the
    check answer recomputed, "answered, NOT as the specification answers"."""
    checks = []
    out = {"checks": checks, "call": None, "reply": None, "finding": None, "signer": None, "after_block": _NO_BLOCK}

    def add(name, ok, why):
        checks.append((name, bool(ok), why))
        return bool(ok)

    c = w.get("claim") if isinstance(w, dict) else None
    ok_format = (isinstance(w, dict) and w.get("witness") == WITNESS_VERSION and w.get("provider") == SERVICE_PROVIDER
                 and isinstance(c, dict) and all(isinstance(c.get(k), str) for k in ("provider", "parameters", "owner", "context", "identifier"))
                 and _uint(c.get("timestampS")) and _uint(c.get("epoch")) and isinstance(w.get("signature"), str))
    if not add("format", ok_format, "%s record of the service" % WITNESS_VERSION if ok_format else "not a %s record of the service" % WITNESS_VERSION):
        return out
    try:
        ident = claim_identifier(c)
    except Exception:
        ident = None
    same = ident == c["identifier"].lower()
    if not add("identifier", same, "hash of provider, parameters and context" if same else "claim identifier differs from the hash of its contents"):
        return out
    out["signer"] = _attested_signer(w, c, ident, attestors, enclaves, add)
    try:
        params = json.loads(c["parameters"])
        ok_params = isinstance(params, dict) and isinstance(params.get("url"), str) and isinstance(params.get("method"), str)
    except Exception:
        params, ok_params = None, False
    if not add("parameters", ok_params, "request parameters read" if ok_params else "parameters are not JSON"):
        return out
    url, want = params["url"], endpoint or SERVICE_URL
    add("endpoint", c["provider"] == "http" and url == want and params["method"] == "POST",
        "POST " + url if url == want else "%s is not %s" % (url, want))
    leaked = [h for h in (k.lower() for k in (params.get("headers") or {})) if h in SECRET_HEADERS]
    add("no key in claim", not leaked, "public headers include " + ", ".join(leaked) if leaked else "no key or cookie in the public headers")
    whole_req = isinstance(params.get("body"), str) and "{{" not in params["body"] and not (params.get("paramValues") or {})
    add("whole request", whole_req, "the attestor read the whole request" if whole_req else "part of the signed request was hidden from the attestor")
    rm = params.get("responseMatches") or []
    pattern = (len(rm) == 1 and rm[0].get("type") == "regex" and rm[0].get("value") == BODY_REGEX and not rm[0].get("invert")
               and len(params.get("responseRedactions") or []) == 0)
    signed_body = _extracted_body(c)
    whole = pattern and signed_body is not None and len(signed_body) > 0
    add("whole body", whole, "the attestor saw and signed the whole response body" if whole
        else "the attestor signed no body: the body it extracted is empty or missing" if pattern
        else "the claim covers only part of the response")
    try:
        call = _jsonrpc_call(json.loads(params["body"]))
        reply = _jsonrpc_result(json.loads(json.loads(c["context"])["extractedParameters"]["body"]), call["id"]) if call else None
    except Exception:
        call, reply = None, None
    out["call"], out["reply"] = call, reply
    ok_read = call is not None and reply is not None
    if not add("service reply read", ok_read, "%s, %s" % (call["tool"], "a refusal" if reply["is_error"] else "an answer") if ok_read
               else "the signed request and body are not a tools/call of %s and its reply" % " or ".join(SERVICE_TOOLS)):
        return out
    measure = measure or _service_measure()
    if measure is not None:
        args = {k: v for k, v in call["arguments"].items() if k not in ("receipt", "publish")}
        try:
            again = measure(args)
        except Exception:
            again = None
        spec_refuses = isinstance(again, dict) and "error" in again
        if reply["is_error"]:
            out["finding"] = "refused as the specification refuses" if spec_refuses else "refused, where the specification answers"
            add("refusal read", True, "%s: %s" % (out["finding"], (reply["answer"].get("error") or reply["text"] or "")[:200]))
        else:
            strip = lambda a: {k: v for k, v in a.items() if k not in ("tool", "receipt", "witness")}  # noqa: E731
            try:
                same = isinstance(again, dict) and not spec_refuses and _service_canonical(strip(again)) == _service_canonical(strip(reply["answer"]))
            except Exception:
                same = False
            out["finding"] = "answered as the specification answers" if same else "answered, NOT as the specification answers"
            add("answer recomputed", same, out["finding"])
    if time:
        ab = after_block_of(w)
        out["after_block"] = ab
        if ab is not _NO_BLOCK:
            add("after block", ab is not None, "signed after Bitcoin block %d (%s)" % (ab["height"], ab["hash"]) if ab
                else "the context names a Bitcoin block in the wrong shape")
    return out


# ---------------------------------------------------------------------------------------------
# witnessed votes: what the measurement service reports for votes sent with witness records
# ---------------------------------------------------------------------------------------------
WITNESS_LIMITS = {"records": 360, "perVoter": 120, "recordBytes": 65536}


def votes_in_reply(text):
    """The votes a reply gives: the "votes" object of the JSON between its first "{" and its last "}"."""
    if not isinstance(text, str):
        return {}
    s = text.strip()
    a, b = s.find("{"), s.rfind("}")
    if a < 0 or b <= a:
        return {}
    try:
        obj = json.loads(s[a:b + 1])
    except ValueError:
        return {}
    if not isinstance(obj, dict) or not isinstance(obj.get("votes"), dict):
        return {}
    return {q: v for q, v in obj["votes"].items() if isinstance(v, str)}


def witness_report(witnesses, votes, attestors, endpoints=None, enclaves=()):
    """For each voter that sent records: every record checked (section 3), and the voter's votes compared with
    the votes in the replies its holding records signed. A voter is witnessed when every record it sent holds
    and every question it voted on has the same label (trimmed, lower case) in a signed reply."""
    voters, witnessed = {}, 0
    for voter in sorted(witnesses):
        records, signed = [], {}
        for w in witnesses[voter] if isinstance(witnesses[voter], list) else []:
            res = check_witness(w, attestors, None, endpoints, time=False, enclaves=enclaves)
            failed = [n for n, ok, _ in res["checks"] if not ok]
            held = not failed
            req, rep = res["request"] or {}, res["reply"] or {}
            records.append({
                "provider": w.get("provider") if isinstance(w, dict) and isinstance(w.get("provider"), str) else None,
                "held": held, "failed": failed, "signer": res["signer"],
                "model_requested": req.get("model") if isinstance(req.get("model"), str) else None,
                "model_reported": rep.get("model") if isinstance(rep.get("model"), str) else None,
                "reply_id": rep.get("id") if isinstance(rep.get("id"), str) else None,
            })
            if held:
                for q, v in votes_in_reply(rep.get("text")).items():
                    signed.setdefault(q, v)
        mine = votes.get(voter) if isinstance(votes, dict) and isinstance(votes.get(voter), dict) else {}
        qs = sorted(mine)
        differ, missing, matched = [], [], 0
        for q in qs:
            if q not in signed:
                missing.append(q)
            elif isinstance(mine[q], str) and signed[q].strip(TRIM_CHARS).lower() == mine[q].strip(TRIM_CHARS).lower():
                matched += 1
            else:
                differ.append(q)
        ok = bool(records) and all(r["held"] for r in records) and len(qs) > 0 and matched == len(qs)
        witnessed += 1 if ok else 0
        voters[voter] = {"records": records, "questions": len(qs), "matched": matched, "differ": differ, "missing": missing, "witnessed": ok}
    return {"method": WITNESS_VERSION, "witnessed_voters": witnessed, "voters_with_records": len(voters), "voters": voters}


def load_attestors(path=ATTESTORS_FILE):
    with open(path, "r", encoding="utf-8") as f:
        return [a["address"].lower() for a in json.load(f)["attestors"]]


def load_enclaves(path=ATTESTORS_FILE):
    """The enclave entries of an attestors file (section 13), each with its root certificate read from the file
    it names, next to the attestors file. A root that is not the certificate root_sha256 names is refused."""
    if HERE not in sys.path:  # also under python -I, which leaves this file's folder off the path
        sys.path.insert(0, HERE)
    import yoriai_enclave as ye  # noqa: E402
    return ye.load_enclaves(path)


# ---------------------------------------------------------------------------------------------
# command line
# ---------------------------------------------------------------------------------------------
def check_block_live(ab):
    """Asks the public block explorers of yoriai_log.py for the block at that height. Returns False only when the
    hash differs (or the explorers disagree); a block no explorer could be asked about is reported and passes."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    try:
        import yoriai_log as yl  # noqa: E402  (imported here: yoriai_log imports this file)
    except ImportError:
        print("after block: not checked (--live needs yoriai_log.py beside this file, as in the repository's python/)")
        return True
    try:
        blk = yl.bitcoin_block(ab["height"], yl._get_bytes)
    except yl.OtsError as e:
        print("after block: %s" % e)
        return False
    if blk is None:
        print("after block: not checked (no explorer answered)")
        return True
    ok = blk[0] == ab["hash"]
    print("after block: Bitcoin block %d (%s, %s) %s, so the attestor signed this record after it" % (
        ab["height"], yl._utc(blk[2]), " and ".join(blk[3]), "has that hash" if ok else "has ANOTHER hash"))
    return ok


def selftest():
    assert keccak256(b"").hex() == "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470"
    assert keccak256(b"abc").hex() == "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45"
    assert keccak256(b"a" * 200).hex() == keccak256(bytes(b"a" * 200)).hex()
    assert jcs({"b": 1, "a": ["x", None, True], "é": "\n"}) == '{"a":["x",null,true],"b":1,"é":"\\n"}'
    print("WITNESS_SELFTEST_PASS")


def cmd_service(argv):
    """python3 yoriai_witness.py service RECORD.json [--attestors FILE]: a record of a call to the service itself."""
    path, att = None, ATTESTORS_FILE
    i = 0
    while i < len(argv):
        if argv[i] == "--attestors":
            att = argv[i + 1]
            i += 2
        else:
            path = argv[i]
            i += 1
    if path is None:
        print("usage: python3 yoriai_witness.py service RECORD.json [--attestors FILE]")
        return 2
    with open(path, "r", encoding="utf-8") as f:
        w = json.load(f)
    res = check_service_witness(w, load_attestors(att), enclaves=load_enclaves(att))
    for name, ok, why in res["checks"]:
        print("%-19s %s  %s" % (name, "ok " if ok else "BAD", why))
    if res["finding"]:
        print("finding: the service %s" % res["finding"])
    if all(ok for _, ok, _ in res["checks"]):
        print("SERVICE_WITNESS_VERIFIED %s" % (res["finding"] or "the reply was read; the reference measure was not at hand"))
        return 0
    print("SERVICE_WITNESS_FAILED")
    return 1


def main(argv):
    if argv and argv[0] == "service":
        return cmd_service(argv[1:])
    if not argv or argv[0] not in ("check", "selftest"):
        print(__doc__.strip())
        return 2
    if argv[0] == "selftest":
        selftest()
        return 0
    args, opts = [], {}
    i = 1
    while i < len(argv):
        if argv[i] == "--live":
            opts["live"] = True
            i += 1
        elif argv[i].startswith("--"):
            opts[argv[i][2:]] = argv[i + 1]
            i += 2
        else:
            args.append(argv[i])
            i += 1
    with open(args[0], "r", encoding="utf-8") as f:
        w = json.load(f)
    attestors = load_attestors(opts.get("attestors", ATTESTORS_FILE))
    enclaves = load_enclaves(opts.get("attestors", ATTESTORS_FILE))
    expect = None
    if "request" in opts:
        with open(opts["request"], "r", encoding="utf-8") as f:
            r = json.load(f)
        expect = {k: r[k] for k in ("provider", "model", "system", "user") if k in r}
    res = check_witness(w, attestors, expect, enclaves=enclaves)
    for name, ok, why in res["checks"]:
        print("%-19s %s  %s" % (name, "ok " if ok else "BAD", why))
    ab = res["after_block"]
    if opts.get("live") and isinstance(ab, dict):
        res["checks"].append(("block live", check_block_live(ab), ""))
    elif opts.get("live"):
        print("after block: this record names no Bitcoin block, so its time is the caller's word (WITNESS.md, section 11)")
    if all(ok for _, ok, _ in res["checks"]):
        r = res["reply"]
        print("WITNESS_VERIFIED %s said model %s (reply %s)" % (w["provider"], r["model"], r["id"]))
        return 0
    print("WITNESS_FAILED")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
