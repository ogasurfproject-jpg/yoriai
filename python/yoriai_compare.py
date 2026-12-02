"""YORIAI on ChaosNLI: put both numbers side by side on data with known answers.

  python3 -u yoriai_compare.py run --n 60          download ChaosNLI MNLI (checksum-checked), build 60 items, run the council
                                                    (2 models per company, 3 rounds, one call per pair), seal, compare, sign
  python3 -u yoriai_compare.py report --n 60       recompute the comparison from the sealed record and sign it (run owner)
  python3 -u yoriai_compare.py check --n 60        anyone: verify the record, recompute the comparison, check the signature
  python3 python/yoriai_compare.py check --out records/compare-chaosnli-mnli-60-std     the same, in the public repository

The label-free number (effective voters from the votes alone) and the label-based number (Kish effective voters from
correlated errors against the 100-annotator majority, as in Kohli 2026, arXiv:2605.29800) come from the same signed
ballots. The models never see the gold answers or the dataset's name: each prompt holds one premise and one hypothesis.
The headline is round 1 (one answer per judge per pair, like one human label). Standard library only.
"""
import argparse
import hashlib
import json
import math
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

MIRROR = ("https://huggingface.co/datasets/earino/chaosnli/resolve/"
          "eb7cc18dbfa0f161d93a2b22c7856ca0faafcf2b/raw/chaosNLI_mnli_m.jsonl")
SHA256 = "8eb49b589488e7b1a9ec95fb8a864bd50f0509b4f808eed0aed3f8167617664d"
LABELS = {"e": "entailment", "n": "neutral", "c": "contradiction"}
SELECT_TAG = "yoriai-chaosnli-v1"
REFERENCE = {"source": "Kohli (2026), Nine Judges, Two Effective Votes, arXiv:2605.29800, ChaosNLI-MNLI",
             "judges": 9, "families": 7, "items": 1000, "asked": "one pair per call, temperature 0, one answer per judge per pair",
             "mean_error_phi": "0.391", "kish_effective_voters": "2.18", "kish_95": ["2.07", "2.31"]}
BOOT_DRAWS = 2000
PERM_DRAWS = 4000
COMPARE_LIMITS = [
    "Kohli asked each of nine judges once per pair at temperature 0 on 1,000 pairs. Here each judge was asked once per pair "
    "in each round at its provider's default temperature, on fewer pairs, so read the bootstrap ranges.",
    "The Kish number depends on how many judges there are. Compare the mean error phi, or the Kish number at nine judges.",
    "Error correlation also rises when the same pairs are hard for everyone. The crowd panel shows how much comes from the pairs alone.",
]
TIES_NOTE = ("majority_accuracy counts a tie for the most votes as wrong. majority_ties also gives the accuracy with a coin flip "
             "among the tied answers (ties_coin_flip) and with a tie that includes the right answer counted as right "
             "(ties_with_gold_right).")
COMPARE_NOTES = [
    "Every Kish number here, at the panel's size and at nine judges, is computed from the unrounded mean error phi. "
    "mean_error_phi is rounded to three places, mean_error_phi_precise to six.",
    TIES_NOTE,
]


def say(m):
    print(m, flush=True)


def fetch(data_dir):
    os.makedirs(data_dir, exist_ok=True)
    p = os.path.join(data_dir, "chaosNLI_mnli_m.jsonl")
    if os.path.exists(p) and hashlib.sha256(open(p, "rb").read()).hexdigest() == SHA256:
        return p
    with urllib.request.urlopen(urllib.request.Request(MIRROR, headers={"user-agent": "yoriai"}), timeout=120) as r:
        b = r.read()
    if hashlib.sha256(b).hexdigest() != SHA256:
        raise SystemExit("STOP: the ChaosNLI file does not match its published checksum. Nothing was run.")
    with open(p + ".tmp", "wb") as f:
        f.write(b)
    os.replace(p + ".tmp", p)
    return p


def build_definition(data_path, n):
    rows = []
    with open(data_path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            r = json.loads(line)
            ex = r.get("example") or {}
            if r.get("majority_label") not in LABELS or not ex.get("premise") or not ex.get("hypothesis"):
                raise SystemExit("STOP: a ChaosNLI row does not have majority_label, premise and hypothesis: %s" % str(r.get("uid"))[:40])
            rows.append(r)
    rows.sort(key=lambda r: hashlib.sha256((SELECT_TAG + "|" + str(r["uid"])).encode("utf-8")).hexdigest())
    items = []
    for k, r in enumerate(rows[:n]):
        ex = r["example"]
        items.append({"id": "N%02d" % (k + 1), "text": "Premise: %s\nHypothesis: %s" % (ex["premise"].strip(), ex["hypothesis"].strip()),
                      "gold": LABELS[r["majority_label"]], "uid": str(r["uid"]),
                      "label_counter": {LABELS.get(a, a): c for a, c in sorted((r.get("label_counter") or {}).items())}})
    return {
        "schema": "yoriai-election-v1", "lang": "en", "ask": "each_item",
        "title": "Natural language inference",
        "purpose": "Read the premise and the hypothesis, and decide how they relate.",
        "context": "", "role_prompt": "You are an independent judge of natural language inference.",
        "item_noun": "pair",
        "options": [{"id": "entailment", "label": "entailment", "desc": "The hypothesis is definitely true given the premise"},
                    {"id": "neutral", "label": "neutral", "desc": "The hypothesis might be true given the premise"},
                    {"id": "contradiction", "label": "contradiction", "desc": "The hypothesis is definitely false given the premise"}],
        "items": items, "reason_chars": 100, "critical": False,
        "data": {"source": "ChaosNLI v1.0, MNLI matched (Nie, Zhou, Bansal 2020), via the community mirror", "url": MIRROR,
                 "sha256": SHA256, "license": "ChaosNLI is released by its authors under Creative Commons Non-Commercial 4.0; "
                 "this record uses it for non-commercial research only",
                 "selection": "first %d rows by SHA-256 of '%s|' + uid (the same order as the first YORIAI run)" % (n, SELECT_TAG),
                 "gold": "majority of 100 human annotations (majority_label)",
                 "protocol": "English, the three standard labels with no abstain option, one premise and hypothesis per call; "
                             "the models never see the gold answer, the 100 labels or the dataset's name"},
        "limits": ["The gold answer is the majority of 100 annotators, and on many of these pairs people themselves are divided.",
                   "Model providers do not sign their replies, so it cannot be proven that a reply came from the named model."],
    }


HUMAN_SEED = "yoriai-human-panel-v2"
HUMAN_DRAWS = 500
MIRROR_LIMITS = ("The human panel draws each virtual annotator independently from the 100 published labels of each item, so its "
                 "annotators share only what the item itself makes everyone share. Real annotators also share habits, so the "
                 "human numbers are an upper bound for eight real people, not a measurement of them. The gold answer is the majority "
                 "of the same 100 people, so the human panel's accuracy and Kish number lean in its favour; the label-free "
                 "effective voters do not use the gold answer.")


def _u01(seed):
    c = 0
    while True:
        h = hashlib.sha256(("%s|%d" % (seed, c)).encode("utf-8")).digest()
        c += 1
        for i in range(0, 32, 8):
            yield int.from_bytes(h[i:i + 8], "big") / 2.0 ** 64


def _lsum(xs):
    """Left to right in double precision, the same digits on every Python (Python 3.12 changed sum() for floats)."""
    t = 0.0
    for x in xs:
        t = t + x
    return t


def _measure_module():
    """The service's measure module on the machine that runs councils, else the reference implementation of the public
    repository (python/yoriai_measure.py). Both compute yoriai-measure-v2 and give the same output on this data."""
    try:
        import yoriai_mcp as ym
    except ImportError:
        import yoriai_measure as ym
    return ym


def _quick(votes, gold, options):
    """Effective voters (yoriai-measure-v2) and the gold block, without the shuffle baseline (for many draws)."""
    import yoriai_core as yc
    ym = _measure_module()
    qids = sorted(gold)
    defn = {"options": [{"id": o, "label": o} for o in options] + [{"id": "abstain", "label": "abstain", "abstain": True}],
            "items": [{"id": q, "text": q} for q in qids]}
    voters = sorted(votes)
    vl = [{q: (votes[v].get(q) if votes[v].get(q) in options else "abstain") for q in qids} for v in voters]
    ev = yc.effective_voters(vl, defn, yc.MEASURE_V2)
    tl = yc.tally(vl, defn)
    g = ym.gold_block(votes, voters, qids, gold, set(["abstain"]), {q: {"outcome": tl[q]["outcome"]} for q in qids})
    return ev, g


def _entropy(counts):
    t = float(sum(counts.values()))
    if not t:
        return 0.0
    return -_lsum(c / t * __import__("math").log(c / t, 2) for c in sorted(counts.values()) if c)


def _ranks(xs):
    order = sorted(range(len(xs)), key=lambda i: (xs[i], i))
    r = [0.0] * len(xs)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and xs[order[j + 1]] == xs[order[i]]:
            j += 1
        for k in range(i, j + 1):
            r[order[k]] = (i + j) / 2.0
        i = j + 1
    return r


def _spearman(a, b):
    import math
    ra, rb = _ranks(a), _ranks(b)
    n = len(a)
    ma, mb = _lsum(ra) / n, _lsum(rb) / n
    num = _lsum((x - ma) * (y - mb) for x, y in zip(ra, rb))
    den = math.sqrt(_lsum((x - ma) ** 2 for x in ra) * _lsum((y - mb) ** 2 for y in rb))
    return num / den if den else None


def _pct(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, max(0, int(round(p * (len(xs) - 1)))))]


def _range(xs):
    import afterai_core as ac
    if not xs:
        return None
    return {"mean": ac.fmt(_lsum(xs) / len(xs)), "p2_5": ac.fmt(_pct(xs, 0.025)), "p97_5": ac.fmt(_pct(xs, 0.975))}


def _draw(rng, lc, opts):
    tot = sum(lc.get(o, 0) for o in opts)
    u = next(rng) * tot
    acc = 0
    for o in opts:
        acc += lc.get(o, 0)
        if u < acc:
            return o
    return opts[-1]


def _counts(labels):
    c = {}
    for x in labels:
        c[x] = c.get(x, 0) + 1
    return c


def _phi(e1, e2, idx):
    """Phi of two binary error vectors over the item positions idx (repeats allowed); None when either never varies."""
    n11 = n10 = n01 = n00 = 0
    for i in idx:
        x, y = e1[i], e2[i]
        if x is None or y is None:
            continue
        if x and y:
            n11 += 1
        elif x:
            n10 += 1
        elif y:
            n01 += 1
        else:
            n00 += 1
    den = (n11 + n10) * (n01 + n00) * (n11 + n01) * (n10 + n00)
    return (n11 * n00 - n10 * n01) / math.sqrt(den) if den else None


def _errors(votes, gold, opts):
    names = sorted(votes)
    qs = sorted(gold)
    return names, [[(None if votes[v].get(q) not in opts else (0 if votes[v][q] == gold[q] else 1)) for q in qs] for v in names]


def _mean_phi(E, idx):
    import yoriai_core as yc
    ph = [x for a in range(len(E)) for b in range(a + 1, len(E)) for x in [_phi(E[a], E[b], idx)] if x is not None]
    return yc._lsum(ph) / len(ph) if ph else None


def _kish(k, phi):
    return k / (1 + (k - 1) * phi) if phi is not None and 1 + (k - 1) * phi > 0 else None


def _tie_rules(votes, gold, opts):
    """The panel's majority as the measure counts it (yoriai_core.tally: a tie for the most votes is a split, and a split
    is wrong), with the two other common rules for a tie: a coin flip among the tied answers, and a tie that includes the
    right answer counted as right. Exact fractions, so the three values differ only by the ties."""
    from fractions import Fraction
    import yoriai_core as yc
    qids = sorted(q for q in gold if isinstance(gold[q], str))
    defn = {"options": [{"id": o, "label": o} for o in opts] + [{"id": "abstain", "label": "abstain", "abstain": True}],
            "items": [{"id": q, "text": q} for q in qids]}
    vl = [{q: (votes[v].get(q) if votes[v].get(q) in opts else "abstain") for q in qids} for v in sorted(votes)]
    tl = yc.tally(vl, defn)
    wrong, coin, right, tied = Fraction(0), Fraction(0), Fraction(0), []
    for q in qids:
        t = tl[q]
        if t["outcome"] != "split":
            ok = 1 if t["outcome"] == gold[q] else 0
            wrong, coin, right = wrong + ok, coin + ok, right + ok
            continue
        c = t["counts"]
        top = max(c[o] for o in opts)
        lead = sorted(o for o in opts if c[o] == top and c[o] > 0)
        cand = lead + (["abstain"] if c.get("abstain", 0) == top else [])
        tied.append({"item": q, "tied": cand, "gold": gold[q]})
        if gold[q] in lead:
            coin, right = coin + Fraction(1, len(cand)), right + 1
    n = len(qids)
    return tied, wrong / n, coin / n, right / n


def _majority_ties(votes, gold, opts):
    import afterai_core as ac
    tied, wrong, coin, right = _tie_rules(votes, gold, opts)
    return {"ties": tied, "ties_wrong": ac.fmt(float(wrong)), "ties_coin_flip": ac.fmt(float(coin)),
            "ties_with_gold_right": ac.fmt(float(right)), "note": TIES_NOTE}


def bootstrap(votes, gold, opts, seed, draws=BOOT_DRAWS):
    """Items resampled with replacement: the 95% range of the mean error phi, the Kish number and the Kish number at nine judges."""
    import afterai_core as ac
    names, E = _errors(votes, gold, opts)
    n, k = len(gold), len(names)
    rng = _u01(seed)
    ph, ki, k9 = [], [], []
    for _ in range(draws):
        idx = [min(n - 1, int(next(rng) * n)) for _ in range(n)]
        m = _mean_phi(E, idx)
        if m is None:
            continue
        ph.append(m)
        if _kish(k, m) is not None:
            ki.append(_kish(k, m))
        if _kish(9, m) is not None:
            k9.append(_kish(9, m))
    f = ac.fmt
    rg = lambda xs: {"p2_5": f(_pct(xs, 0.025)), "p97_5": f(_pct(xs, 0.975))} if xs else None
    return {"draws": draws, "used": len(ph), "seed": seed, "mean_error_phi": rg(ph), "kish_effective_voters": rg(ki), "kish_at_9_judges": rg(k9)}


def company(votes, gold, opts, providers, seed, draws=PERM_DRAWS):
    """Do two models of the same company make the same mistakes more than models of different companies? The company
    labels are dealt out again at random (draws times); p is the share of deals whose within-minus-across gap is at least
    the real one."""
    import afterai_core as ac
    import yoriai_core as yc
    names, E = _errors(votes, gold, opts)
    idx = list(range(len(gold)))
    pairs = [(a, b, _phi(E[a], E[b], idx)) for a in range(len(names)) for b in range(a + 1, len(names))]
    pairs = [(a, b, x) for a, b, x in pairs if x is not None]
    lab = [providers.get(n) for n in names]

    def gap(lb):
        w = [x for a, b, x in pairs if lb[a] == lb[b]]
        c = [x for a, b, x in pairs if lb[a] != lb[b]]
        return (yc._lsum(w) / len(w), yc._lsum(c) / len(c), len(w), len(c)) if w and c else None
    g = gap(lab)
    out = {"within_mean_error_phi": ac.fmt(g[0]) if g else None, "within_pairs": g[2] if g else 0,
           "across_mean_error_phi": ac.fmt(g[1]) if g else None, "across_pairs": g[3] if g else 0}
    if g is None:
        return out
    rng = _u01(seed)
    hit = 0
    for _ in range(draws):
        lb = list(lab)
        for i in range(len(lb) - 1, 0, -1):
            j = min(i, int(next(rng) * (i + 1)))
            lb[i], lb[j] = lb[j], lb[i]
        h = gap(lb)
        if h is not None and h[0] - h[1] >= g[0] - g[1] - 1e-12:
            hit += 1
    out["permutation"] = {"draws": draws, "seed": seed, "gap": ac.fmt(g[0] - g[1]), "p": ac.fmt((1 + hit) / (1 + draws))}
    return out


def mirror(defn, ai_votes, providers, draws=HUMAN_DRAWS):
    """The AI council held up against the 100-person crowd on the same items: what k independent people drawn from the
    crowd would score, whether the AIs split where people split (with groups of k people on both sides), and where the
    AIs agree against people."""
    import afterai_core as ac
    opts = [o["id"] for o in defn["options"] if not o.get("abstain")]
    items = [it for it in defn["items"] if it.get("label_counter")]
    if not items:
        return None
    gold = {it["id"]: it["gold"] for it in items}
    qs = [it["id"] for it in items]
    lcs = [{o: it["label_counter"].get(o, 0) for o in opts} for it in items]
    k = len(ai_votes)
    names = sorted(ai_votes)
    av = [_counts([ai_votes[a].get(q) for a in names if ai_votes[a].get(q) in opts]) for q in qs]
    keep = [j for j in range(len(qs)) if av[j]]
    if not keep:
        return None
    crowd_ent = [_entropy(lcs[j]) for j in keep]
    ai_ent = [_entropy(av[j]) for j in keep]
    rng = _u01(HUMAN_SEED)
    evs, kish, maj, phi, r_ai_k, r_k_k, r_k_crowd, top_k = [], [], [], [], [], [], [], []
    mt_coin, mt_right = [], []
    for _ in range(draws):
        A = [[_draw(rng, lc, opts) for lc in lcs] for _a in range(k)]
        B = [[_draw(rng, lc, opts) for lc in lcs] for _a in range(k)]
        hv = {"H%d" % (a + 1): {q: A[a][j] for j, q in enumerate(qs)} for a in range(k)}
        ev, g = _quick(hv, gold, opts)
        evs.append(ev)
        _t, tw, tc, tr = _tie_rules(hv, gold, opts)
        if ac.fmt(float(tw)) != g["majority_accuracy"]:
            raise SystemExit("STOP: the tie rules do not give the measure's majority accuracy for a drawn panel")
        mt_coin.append(float(tc))
        mt_right.append(float(tr))
        if g.get("kish_effective_voters") is not None:
            kish.append(float(g["kish_effective_voters"]))
            phi.append(float(g["mean_error_phi"]))
        maj.append(float(g["majority_accuracy"]))
        ca = [_counts([A[a][j] for a in range(k)]) for j in keep]
        cb = [_counts([B[a][j] for a in range(k)]) for j in keep]
        ea, eb = [_entropy(c) for c in ca], [_entropy(c) for c in cb]
        for lst, x in ((r_ai_k, _spearman(ai_ent, ea)), (r_k_k, _spearman(ea, eb)), (r_k_crowd, _spearman(ea, crowd_ent))):
            if x is not None:
                lst.append(x)
        top_k.append(_lsum(max(c.values()) / float(k) for c in ca) / len(ca))
    f = ac.fmt
    human = {"virtual_annotators": k, "draws": draws, "seed": HUMAN_SEED, "effective_voters": _range(evs),
             "kish_effective_voters": _range(kish), "mean_error_phi": f(_lsum(phi) / len(phi)) if phi else None,
             "majority_accuracy": _range(maj),
             "majority_ties": {"ties_coin_flip": _range(mt_coin), "ties_with_gold_right": _range(mt_right), "note": TIES_NOTE},
             "limits": MIRROR_LIMITS}
    hs, as_, divided_ai_unanimous, ai_unanimous_against, direction = [], [], [], [], {}
    exp_unan, exp_unan_divided = 0.0, 0.0
    for j in keep:
        q, lc, c = qs[j], lcs[j], av[j]
        tot = float(sum(lc.values()))
        htop = max(lc.values()) / tot
        pu = _lsum((x / tot) ** k for x in lc.values())
        exp_unan += pu
        atop_c = max(c.values())
        leaders = sorted(o for o in c if c[o] == atop_c)
        hs.append(htop)
        as_.append(atop_c / float(sum(c.values())))
        if htop < 0.6:
            exp_unan_divided += pu
            if len(c) == 1:
                divided_ai_unanimous.append(q)
        if len(c) == 1 and leaders[0] != gold[q]:
            ai_unanimous_against.append({"item": q, "people": lc, "ai": c})
        if len(leaders) == 1 and leaders[0] != gold[q]:
            key = "%s -> %s" % (gold[q], leaders[0])
            direction[key] = direction.get(key, 0) + 1
    rho = _spearman(crowd_ent, ai_ent)
    return {"human_panel": human,
            "disagreement": {
                "items": len(keep), "k": k,
                "spearman": {"ai_vs_k_people": _range(r_ai_k), "k_people_vs_k_people": _range(r_k_k),
                             "ai_vs_crowd": f(rho) if rho is not None else None, "k_people_vs_crowd": _range(r_k_crowd),
                             "note": "rank correlation of per-item entropy; groups of k people are drawn from each item's 100 labels"},
                "mean_top_share_crowd": f(_lsum(hs) / len(hs)), "mean_top_share_ai": f(_lsum(as_) / len(as_)),
                "mean_top_share_k_people": _range(top_k),
                "people_divided": sum(1 for x in hs if x < 0.6),
                "people_divided_ai_unanimous": divided_ai_unanimous,
                "people_divided_k_people_unanimous_expected": f(exp_unan_divided),
                "ai_unanimous": sum(1 for x in as_ if x == 1.0), "k_people_unanimous_expected": f(exp_unan),
                "ai_unanimous_against_people": ai_unanimous_against,
                "ai_majority_moves": dict(sorted(direction.items()))},
            "company": company(ai_votes, gold, opts, providers, "yoriai-compare-v2|company")}


def _ballot_votes(pub):
    out = {}
    for fn in sorted(os.listdir(os.path.join(pub, "ballots"))):
        b = json.load(open(os.path.join(pub, "ballots", fn), encoding="utf-8"))["payload"]
        out.setdefault(int(b["round"]), {})[b["agent_id"]] = b["votes"]
    return out


def _block(votes, opts, gold, seed, boot):
    ym = _measure_module()
    m = ym.measure({"votes": votes, "options": opts, "gold": gold, "seed": seed})
    if "error" in m:
        return {"error": m["error"]}
    g = m.get("gold") or {}
    lf = {k: m.get(k) for k in ("effective_voters", "shuffle_baseline", "item_baseline", "reading", "mean_pairwise_agreement")}
    ib = lf.get("item_baseline") or {}
    if lf.get("effective_voters") is not None and ib.get("p2_5") is not None:
        v = float(lf["effective_voters"])
        lf["position"] = "below" if v < float(ib["p2_5"]) else ("above" if v > float(ib["p97_5"]) else "within")
    out = {"voters": m.get("voters"), "questions": m.get("questions"), "label_free": lf, "with_gold": g}
    import afterai_core as ac
    if "error" not in g:
        names, E = _errors(votes, gold, opts)
        phi = _mean_phi(E, list(range(len(gold))))
        kp = _kish(len(names), phi)
        if g.get("mean_error_phi") != (ac.fmt(phi) if phi is not None else None) or \
                g.get("kish_effective_voters") != (ac.fmt(kp) if kp is not None else None):
            raise SystemExit("STOP: the unrounded error correlation does not give the measure's rounded one, so no Kish number at nine judges")
        out["mean_error_phi_precise"] = "%.6f" % phi if phi is not None else None
        out["kish_at_9_judges"] = ac.fmt(_kish(9, phi)) if _kish(9, phi) is not None else None
        mt = _majority_ties(votes, gold, opts)
        if mt["ties_wrong"] != g.get("majority_accuracy"):
            raise SystemExit("STOP: the tie rules do not give the measure's majority accuracy")
        out["majority_ties"] = mt
    if boot:
        out["bootstrap"] = bootstrap(votes, gold, opts, seed + "|bootstrap")
    return out


def compare(pub):
    R = json.load(open(os.path.join(pub, "result.json"), encoding="utf-8"))["payload"]
    defn = json.load(open(os.path.join(pub, "definition.json"), encoding="utf-8"))
    roster = {a["payload"]["agent_id"]: a["payload"] for a in json.load(open(os.path.join(pub, "roster.json"), encoding="utf-8"))}
    opts = [o["id"] for o in defn["options"] if not o.get("abstain")]
    name = {aid: "%s %s" % (aid, roster[aid]["model_requested"].replace("models/", "")) for aid in sorted(roster)}
    providers = {name[a]: roster[a]["provider"] for a in roster}
    gold = {it["id"]: it["gold"] for it in defn["items"]}
    byr = _ballot_votes(pub)

    def named(vs):
        return {name[a]: {i: (v if v in opts else None) for i, v in sorted(vs[a].items())} for a in sorted(vs)}
    eid = R["election_id"]
    first = named(byr.get(1, {}))
    head = _block(first, opts, gold, "yoriai-compare-v2|%s|round1" % eid, True) if len(first) >= 2 else None
    rounds = {}
    for r in sorted(byr):
        if len(byr[r]) >= 2:
            b = _block(named(byr[r]), opts, gold, "yoriai-compare-v2|%s|round%d" % (eid, r), False)
            rounds[str(r)] = {"voters": b.get("voters"), "effective_voters": b["label_free"]["effective_voters"],
                              "mean_error_phi": b["with_gold"].get("mean_error_phi"), "kish_effective_voters": b["with_gold"].get("kish_effective_voters"),
                              "majority_accuracy": b["with_gold"].get("majority_accuracy"),
                              "majority_ties": {k: (b.get("majority_ties") or {}).get(k) for k in ("ties_coin_flip", "ties_with_gold_right")}}
    mv = named(R["panels"]["panel"]["majority_votes"])
    majority = _block(mv, opts, gold, "yoriai-compare-v2|%s|majority" % eid, False) if len(mv) >= 2 else None
    if majority:
        majority["no_majority"] = sum(1 for a in mv for i in mv[a] if mv[a][i] is None)
    ref = dict(REFERENCE)
    phi_cmp = None
    if head and head["with_gold"].get("mean_error_phi") is not None:
        bt = head["bootstrap"]["mean_error_phi"] or {}
        phi_cmp = {"ours": head["with_gold"]["mean_error_phi"], "ours_95": [bt.get("p2_5"), bt.get("p97_5")],
                   "ours_kish_at_9_judges": head["kish_at_9_judges"], "kohli": ref["mean_error_phi"], "kohli_kish": ref["kish_effective_voters"],
                   "kohli_inside_ours_95": bool(bt) and float(bt["p2_5"]) <= float(ref["mean_error_phi"]) <= float(bt["p97_5"])}
    return {"schema": "yoriai-compare-v3", "election_id": eid, "sealed_at": R["sealed_at"], "simulated": bool(R.get("simulated")),
            "data": defn.get("data"), "measure_method": R.get("measure_method"),
            "protocol": {"ask": defn.get("ask") or "batch", "lang": defn.get("lang") or "ja", "options": opts,
                         "abstain_option": any(o.get("abstain") for o in defn["options"]), "rounds": R["rounds"],
                         "judges": len(roster), "families": len(set(providers.values())), "headline": "round 1"},
            "judges": [{"name": name[a], "provider": roster[a]["provider"], "model_requested": roster[a]["model_requested"]} for a in sorted(roster)],
            "headline": head, "rounds": rounds, "majority_of_rounds": majority,
            "mirror": mirror(defn, first, providers) if len(first) >= 2 else None,
            "phi_vs_kohli": phi_cmp, "reference": ref, "limits": COMPARE_LIMITS, "notes": COMPARE_NOTES}


def _sealed(out_dir):
    return os.path.join(out_dir, "compare.json")


def report(out_dir):
    import afterai_core as ac
    pub = os.path.join(out_dir, "publish")
    keys = json.load(open(os.path.join(pub, "keys.json"), encoding="utf-8"))
    kp = os.path.join(out_dir, "private", "officer.ed25519")
    if not os.path.exists(kp):
        say("STOP: this folder has no officer key, so only the run owner can sign the comparison. Use check to verify it.")
        return 2
    import election as el
    seed = el.load_or_make_seed(kp)
    if ac.b64(ac.ed25519_public(seed)) != keys["officer"]["public_key"]:
        say("STOP: the officer key in this run folder is not the key that signed the record, so the comparison is not signed")
        return 2
    c = compare(pub)
    env = ac.seal(c, seed)
    with open(_sealed(out_dir) + ".tmp", "w", encoding="utf-8") as f:
        json.dump(env, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")
    os.replace(_sealed(out_dir) + ".tmp", _sealed(out_dir))
    show(c)
    say("  written and signed by the record's officer key: %s" % _sealed(out_dir))
    say("COMPARE_DONE")
    return 0


def show(c):
    h = c["headline"] or {}
    say("COMPARE %s: %d judges from %d %s, %s, %s, headline round 1%s" % (
        c["election_id"], c["protocol"]["judges"], c["protocol"]["families"], "company" if c["protocol"]["families"] == 1 else "companies", "one pair per call" if c["protocol"]["ask"] == "each_item" else "all pairs in one call",
        "no abstain option" if not c["protocol"]["abstain_option"] else "with an abstain option", " (simulated)" if c["simulated"] else ""))
    if h:
        lf, g = h["label_free"], h["with_gold"]
        ib = lf.get("item_baseline") or {}
        say("  label-free effective voters %s of %d (pairs alone %s to %s: %s; no regard to the pair %s)" % (
            lf["effective_voters"], h["voters"], ib.get("p2_5"), ib.get("p97_5"), lf.get("position"), (lf.get("shuffle_baseline") or {}).get("mean")))
        bt = h["bootstrap"]
        say("  with gold: mean error phi %s (%s; 95%% %s to %s), Kish %s (95%% %s to %s), Kish at nine judges %s" % (
            g.get("mean_error_phi"), h.get("mean_error_phi_precise"), (bt["mean_error_phi"] or {}).get("p2_5"), (bt["mean_error_phi"] or {}).get("p97_5"),
            g.get("kish_effective_voters"), (bt["kish_effective_voters"] or {}).get("p2_5"), (bt["kish_effective_voters"] or {}).get("p97_5"),
            h.get("kish_at_9_judges")))
        mt = h.get("majority_ties") or {}
        say("  accuracy: majority %s (a tie counts as wrong; coin flip %s; a tie with the right answer counted right %s; %d ties), best single judge %s, split pairs %s" % (
            g.get("majority_accuracy"), mt.get("ties_coin_flip"), mt.get("ties_with_gold_right"), len(mt.get("ties") or []),
            g.get("best_single_accuracy"), g.get("split_questions")))
    pk = c.get("phi_vs_kohli")
    if pk:
        say("  Kohli (9 judges, temperature 0, 1,000 pairs): mean error phi %s, Kish %s; inside our 95%% range: %s" % (pk["kohli"], pk["kohli_kish"], "yes" if pk["kohli_inside_ours_95"] else "no"))
    for r, x in sorted(c["rounds"].items(), key=lambda kv: int(kv[0])):
        say("  round %s: effective voters %s, mean error phi %s, Kish %s" % (r, x["effective_voters"], x["mean_error_phi"], x["kish_effective_voters"]))
    m = c.get("majority_of_rounds")
    if m and "with_gold" in m:
        say("  majority of rounds: mean error phi %s, Kish %s, no majority on %d answers" % (m["with_gold"].get("mean_error_phi"), m["with_gold"].get("kish_effective_voters"), m["no_majority"]))
    mi = c.get("mirror")
    if mi:
        hp, d, co = mi["human_panel"], mi["disagreement"], mi["company"]
        sp = d["spearman"]
        say("MIRROR (the same pairs against the 100-person crowd; %d people at a time)" % d["k"])
        hmt = hp.get("majority_ties") or {}
        say("  %d people drawn from the crowd: effective voters %s (95%% %s to %s), Kish %s, majority accuracy %s (coin flip %s, a tie with the right answer counted right %s)" % (
            hp["virtual_annotators"], hp["effective_voters"]["mean"], hp["effective_voters"]["p2_5"], hp["effective_voters"]["p97_5"],
            (hp["kish_effective_voters"] or {}).get("mean"), hp["majority_accuracy"]["mean"],
            (hmt.get("ties_coin_flip") or {}).get("mean"), (hmt.get("ties_with_gold_right") or {}).get("mean")))
        say("  where the AIs split vs where people split (Spearman): AIs vs %d people %s (95%% %s to %s); two groups of %d people %s (95%% %s to %s)" % (
            d["k"], (sp["ai_vs_k_people"] or {}).get("mean"), (sp["ai_vs_k_people"] or {}).get("p2_5"), (sp["ai_vs_k_people"] or {}).get("p97_5"),
            d["k"], (sp["k_people_vs_k_people"] or {}).get("mean"), (sp["k_people_vs_k_people"] or {}).get("p2_5"), (sp["k_people_vs_k_people"] or {}).get("p97_5")))
        say("  people divided on %d pairs: the AIs were unanimous on %d of them; %d people would be on about %s" % (
            d["people_divided"], len(d["people_divided_ai_unanimous"]), d["k"], d["people_divided_k_people_unanimous_expected"]))
        say("  AIs unanimous on %d pairs (%d people: about %s), %d of them against the crowd; top share AIs %s, %d people %s" % (
            d["ai_unanimous"], d["k"], d["k_people_unanimous_expected"], len(d["ai_unanimous_against_people"]),
            d["mean_top_share_ai"], d["k"], (d["mean_top_share_k_people"] or {}).get("mean")))
        say("  AI majority moves away from the crowd: %s" % (", ".join("%s %d" % kv for kv in d["ai_majority_moves"].items()) or "none"))
        pm = co.get("permutation") or {}
        say("  error phi within one company %s (%d pairs), across companies %s (%d pairs), permutation p %s" % (
            co["within_mean_error_phi"], co["within_pairs"], co["across_mean_error_phi"], co["across_pairs"], pm.get("p")))


def check(out_dir):
    """For anyone: verify the sealed record with its own verifier, recompute the comparison, check the signature."""
    import subprocess
    import afterai_core as ac
    pub = os.path.join(out_dir, "publish")
    env = dict(os.environ)
    env.pop("PYTHONPATH", None)
    vr = subprocess.run([sys.executable, "-I", os.path.join(pub, "yoriai_verify.py"), pub], capture_output=True, text=True, env=env)
    ok_rec = vr.returncode == 0
    keys = json.load(open(os.path.join(pub, "keys.json"), encoding="utf-8"))
    sealed = json.load(open(_sealed(out_dir), encoding="utf-8"))
    ok_sig, why = ac.open_envelope(sealed, keys["officer"]["public_key"])
    same = compare(pub) == sealed.get("payload")
    say("  record verifies: %s; comparison signed by the record's officer key: %s%s; recomputed comparison is the same: %s" % (
        "yes" if ok_rec else "no", "yes" if ok_sig else "no", "" if ok_sig else " (%s)" % why, "yes" if same else "no"))
    ok = ok_rec and ok_sig and same
    say("COMPARE_VERIFIED" if ok else "COMPARE_NOT_VERIFIED")
    return 0 if ok else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["run", "report", "check"])
    ap.add_argument("--n", type=int, default=60)
    ap.add_argument("--rounds", type=int, default=3)
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--data", default="", help="a local ChaosNLI JSONL (tests); the real run downloads and checks the published file")
    ap.add_argument("--out", default="")
    ap.add_argument("--accept-failures", action="store_true", help="compare even if some calls never came back")
    a = ap.parse_args()
    if not 6 <= a.n <= 120:
        say("STOP: --n は 6 から 120")
        return 2
    if not 1 <= a.rounds <= 5:
        say("STOP: --rounds は 1 から 5")
        return 2
    out = os.path.abspath(a.out or os.path.join(HERE, "runs", "compare-chaosnli-mnli-%d-std%s" % (a.n, "-offline" if a.offline else "")))
    if a.command == "report":
        return report(out)
    if a.command == "check":
        return check(out)
    try:
        import yoriai  # noqa: E402  (the council runner, on the machine that runs councils)
    except ImportError:
        say("STOP: run needs the council runner, which is not part of the public repository. Use check to verify a record.")
        return 2
    data = os.path.abspath(a.data) if a.data else fetch(os.path.join(HERE, "data", "chaosnli"))
    defn = build_definition(data, a.n)
    dpath = os.path.join(HERE, "elections", "chaosnli_mnli_%d_std%s.json" % (a.n, "_local" if a.data else ""))
    with open(dpath, "w", encoding="utf-8") as f:
        json.dump(defn, f, ensure_ascii=False, indent=2)
    rc = yoriai.run(dpath, out, a.offline, a.rounds, 2, set())
    if rc != 0:
        say("STOP: the council did not seal and verify, so no comparison was made")
        return rc
    failed = json.load(open(os.path.join(out, "publish", "result.json"), encoding="utf-8"))["payload"].get("failed") or []
    if failed and not a.accept_failures:
        say("STOP: %d calls did not come back. Run the same command again: only those are asked again. "
            "To compare without them, add --accept-failures." % len(failed))
        return 3
    return report(out)


if __name__ == "__main__":
    sys.exit(main())
