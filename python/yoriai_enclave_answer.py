# SPDX-License-Identifier: Apache-2.0
"""Reading an answer of an enclave fetch call (ENCLAVE_FETCH.md section 2, `response.raw_b64`): the bytes after TLS
decryption, as the server sent them. ENCLAVE_FETCH.md section 7, "Reading the answers", gives the rules; this is the
twin of js/enclave_answer.js and gives the same results on vectors/enclave-answer-v1.json.

  1. the status line and headers end at the first CRLF CRLF;
  2. the body: with `transfer-encoding: chunked`, the chunks joined (extensions and trailers dropped); with
     `content-length` (and no transfer-encoding), that many bytes; with neither, every byte up to the close;
  3. the reply text, by the body shape of the run config (not by provider: Gemini goes through Google's
     OpenAI-compatible path): `anthropic-messages`, the `text` of every `content` part of type `text`, joined;
     `chat-completions`, `choices[0].message.content`;
  4. the votes: the `votes` object of the JSON between the first `{` and the last `}` of the reply text, string values
     only (WITNESS.md section 10, as votes_in_reply). Text around the JSON, such as a ```json fence, is not read.

read_answer never raises; what it cannot read is named in `problem` and the fields after it are None.
Standard library only."""
import base64
import json
import re

from yoriai_witness import votes_in_reply


def _no_constants(name):
    raise ValueError("not JSON: " + name)  # NaN and Infinity are not JSON; JavaScript's JSON.parse refuses them too


def http_body(raw):
    """-> {status, headers: [[name lower-cased, value trimmed]], framing, body (bytes) or None, problem}."""
    raw = bytes(raw)
    out = {"status": None, "headers": [], "framing": None, "body": None, "problem": None}
    m = re.match(rb"HTTP/1\.1 (\d{3}) ", raw[:64])
    if not m:
        out["problem"] = "no HTTP/1.1 status line"
        return out
    out["status"] = int(m.group(1))
    cut = raw.find(b"\r\n\r\n")
    if cut < 0:
        out["problem"] = "the headers do not end"
        return out
    hs = []
    for line in raw[:cut].decode("latin-1").split("\r\n")[1:]:
        k = line.find(":")
        hs.append([line.strip(" \t").lower(), ""] if k < 0 else [line[:k].strip(" \t").lower(), line[k + 1:].strip(" \t")])
    out["headers"] = hs
    allv = lambda n: [v for k, v in hs if k == n]  # noqa: E731
    rest = raw[cut + 4:]
    te, cl = allv("transfer-encoding"), allv("content-length")
    if te:
        out["framing"] = "chunked"
        if ",".join(x.strip(" \t").lower() for x in ",".join(te).split(",") if x.strip(" \t")) != "chunked":
            out["framing"] = "transfer-encoding: " + ", ".join(te).lower()
            out["problem"] = "a transfer-encoding other than chunked"
            return out
        parts, i = [], 0
        while True:
            e = rest.find(b"\r\n", i)
            if e < 0:
                out["problem"] = "the answer ends inside the chunks"
                return out
            size_text = rest[i:e].decode("latin-1").split(";")[0].strip(" \t")
            if not re.fullmatch(r"[0-9a-fA-F]{1,8}", size_text):
                out["problem"] = "a bad chunk size"
                return out
            size = int(size_text, 16)
            if size == 0:
                t = e + 2
                while True:
                    f = rest.find(b"\r\n", t)
                    if f < 0:
                        out["problem"] = "the answer ends inside the trailers"
                        return out
                    if f == t:
                        t = f + 2
                        break
                    t = f + 2
                if t != len(rest):
                    out["problem"] = "bytes after the last chunk"
                    return out
                break
            if e + 2 + size + 2 > len(rest):
                out["problem"] = "the answer ends inside a chunk"
                return out
            if rest[e + 2 + size:e + 4 + size] != b"\r\n":
                out["problem"] = "a chunk does not end with CRLF"
                return out
            parts.append(rest[e + 2:e + 2 + size])
            i = e + 2 + size + 2
        out["body"] = b"".join(parts)
        return out
    if cl:
        out["framing"] = "content-length"
        if any(v != cl[0] for v in cl) or not re.fullmatch(r"\d{1,12}", cl[0]):
            out["problem"] = "a bad content-length"
            return out
        size = int(cl[0])
        if len(rest) < size:
            out["problem"] = "the answer is shorter than its content-length"
            return out
        if len(rest) > size:
            out["problem"] = "bytes after the body"
            return out
        out["body"] = rest
        return out
    out["framing"] = "until close"
    out["body"] = rest
    return out


def reply_text(shape, js):
    """The reply text, or None when the body has none in that shape."""
    if not isinstance(js, dict):
        return None
    if shape == "anthropic-messages":
        if not isinstance(js.get("content"), list):
            return None
        return "".join(c["text"] for c in js["content"] if isinstance(c, dict) and c.get("type") == "text" and isinstance(c.get("text"), str))
    if shape == "chat-completions":
        ch = js.get("choices")
        c = ch[0].get("message", {}).get("content") if isinstance(ch, list) and ch and isinstance(ch[0], dict) and isinstance(ch[0].get("message"), dict) else None
        return c if isinstance(c, str) else None
    return None


def read_answer(raw, shape):
    """-> {status, framing, problem, text, votes}; votes is {} when the text has no readable votes object."""
    h = http_body(raw)
    out = {"status": h["status"], "framing": h["framing"], "problem": h["problem"], "text": None, "votes": None}
    if h["problem"]:
        return out
    try:
        js = json.loads(h["body"].decode("utf-8"), parse_constant=_no_constants)
    except (UnicodeDecodeError, ValueError):
        out["problem"] = "the body is not UTF-8 JSON"
        return out
    out["text"] = reply_text(shape, js)
    if out["text"] is None:
        out["problem"] = ("no reply text in the %s shape" % shape) if h["status"] == 200 else "HTTP %d" % h["status"]
        return out
    out["votes"] = votes_in_reply(out["text"])
    return out


# ---------------------------------------------------------------------------------------------
# The votes of a run (ENCLAVE_FETCH.md section 7, "Counting the votes"): the rules below are those already in force,
# copied here so a reader gets the same table: the first answer counts (RUN_PLAN_1.md section 4, the checker's
# first_answers); a call asks one item; a vote is read as the council records read it (python/yoriai_core.py,
# parse_choice_text, SPEC.md section 9); a missing vote goes to yoriai-measure-v2 as null, an abstention.
# ---------------------------------------------------------------------------------------------
def _alias_map(defn):
    m = {}
    for o in defn["options"]:
        for a in [o["id"], o.get("label", "")] + list(o.get("aliases", []) or []):
            if a:
                m[a.strip().lower()] = o["id"]
                m[a.strip()] = o["id"]
    return m


def vote_of_text(text, defn, qid):
    """-> (option id or None, None or why): the "votes" object of the JSON between the first { and the last } of the
    reply text, its value for qid compared with each option's id, label and aliases, trimmed and lower-cased."""
    if not isinstance(text, str):
        return None, "no text"
    s = text.strip()
    a, b = s.find("{"), s.rfind("}")
    if a < 0 or b <= a:
        return None, "no JSON object in the reply"
    try:
        obj = json.loads(s[a:b + 1], parse_constant=_no_constants)
    except ValueError:
        return None, "the reply is not valid JSON"
    if not isinstance(obj, dict) or not isinstance(obj.get("votes"), dict):
        return None, "no votes object"
    v = obj["votes"].get(qid)
    if not isinstance(v, str):
        return None, "missing vote for " + qid
    amap = _alias_map(defn)
    o = amap.get(v.strip().lower(), amap.get(v.strip()))
    if o is None:
        return None, "unknown option for " + qid
    return o, None


def run_votes(calls, first_answers, selected, models, shape, defn):
    """The votes of one run's plan and provider.
    calls: every call record the bundle holds (its records and plan_log.runs); first_answers: the checker's;
    -> {"votes": {model: {question: option id or None}}, "answers": [...], "missing": [{question_id, model, why}]}."""
    by = {}
    for c in calls:
        if isinstance(c, dict) and c.get("kind") == "call" and isinstance(c.get("body"), dict):
            by[(c["body"].get("run"), c.get("seq"))] = c
    first = {(a["question_id"], a["model"]): a for a in first_answers}
    votes, answers, missing = {}, [], []
    for m in models:
        votes[m] = {}
        for q in selected:
            a = first.get((q, m))
            if a is None:
                votes[m][q] = None
                missing.append({"question_id": q, "model": m, "why": "no answer"})
                continue
            c = by.get((a["run"], a["seq"]))
            resp = (c or {}).get("body", {}).get("response") or {}
            raw = base64.b64decode(resp.get("raw_b64") or "") if isinstance(resp.get("raw_b64"), str) else b""
            r = read_answer(raw, shape)
            vote, why = None, None
            if r["status"] is not None and r["status"] != 200:
                why = "HTTP %d" % r["status"]
            elif r["problem"]:
                why = r["problem"]
            else:
                vote, err = vote_of_text(r["text"], defn, q)
                if err:
                    why = "no vote: " + err
            votes[m][q] = vote
            answers.append({"question_id": q, "model": m, "run": a["run"], "seq": a["seq"], "status": r["status"], "framing": r["framing"], "vote": vote, "why": why})
            if why:
                missing.append({"question_id": q, "model": m, "why": why})
    return {"votes": votes, "answers": answers, "missing": missing}


def bundle_votes(bundle, check, defn):
    """The votes of a bundle the checker found WHOLE_RUN_VERIFIED (check is check_bundle's result), with the definition
    of its questions (an election file: options with id, label, aliases; items with id and text)."""
    if not isinstance(check, dict) or check.get("verdict") != "WHOLE_RUN_VERIFIED":
        return {"error": "the bundle is not WHOLE_RUN_VERIFIED (%s): no vote is read" % (check or {}).get("verdict")}
    run = bundle["run"]
    start = next(r for r in bundle["records"] if r.get("kind") == "run_start" and r["body"].get("run") == run)
    cfg = bundle["plan_log"]["config"]
    role = next(x["role"] for x in cfg["bundles"] if x["bundle_sha256"] == start["body"]["bundle_sha256"])
    prov = next(p for p in cfg["providers"] if p["provider"] == start["body"]["plan"]["provider"])
    selected = start["body"]["selected"]
    items = {it["id"]: it.get("text") for it in defn["items"]}
    texts = {q["id"]: q["text"] for q in bundle["questions"]["questions"]}
    for q in selected:
        if items.get(q) != texts.get(q):
            return {"error": "question %s of the bundle is not item %s of the definition" % (q, q)}
    calls = list(bundle["records"]) + [r for ch in (bundle["plan_log"].get("runs") or []) if isinstance(ch, list) for r in ch]
    out = run_votes(calls, check["facts"].get("first_answers") or [], selected, prov["models"][role], prov["shape"], defn)
    out.update({"provider": prov["provider"], "role": role, "run": run, "selected": selected})
    return out
