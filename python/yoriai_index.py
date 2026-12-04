"""YORIAI monthly AI independence index.

  python3 -u yoriai_index.py run --month 2026-12              run the council (2 models per company, 3 rounds), seal, build the issue
  python3 -u yoriai_index.py build --month 2026-12            rebuild the issue from the sealed record only (no AI calls)
  python3 -u yoriai_index.py registry                         rewrite worker/src/index_registry.js from worker/src/index_data/
  python3 -u yoriai_index.py check-live https://yoriai-ai.com/index/2026-12
                                                              download the published bundle, verify every signature and number,
                                                              and recompute the index from the record
  python3 yoriai_index.py verify bundle.json index.json      the same check for anyone, offline, from two downloaded files.
                                                              This file travels inside bundle.json, and the verifier it runs
                                                              (yoriai_verify.py and its core) comes from the record itself.

Every number in the issue is computed from the signed record by build_index(), so anyone can recompute it.
Standard library only.
"""
import argparse
import html as H
import json
import math
import os
import re
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
try:
    import yoriai_core as yc  # noqa: E402
except ImportError:  # an outsider's folder holds only this file; verify loads the core from the record
    yc = None


class _MiniEl:
    """Enough of election.py for check-live on a machine that only has the public files."""

    @staticmethod
    def say(msg):
        print(msg, flush=True)

    @staticmethod
    def write_json(path, obj):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, indent=2, sort_keys=True)
            f.write("\n")

    @staticmethod
    def http_json(method, url, headers, body=None, timeout=120):
        import urllib.request
        req = urllib.request.Request(url, method=method, headers=dict(headers or {}, **{"user-agent": "yoriai-index"}))
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, json.loads(r.read().decode("utf-8"))
        except Exception as e:
            return getattr(e, "code", 0), None


def _el():
    try:
        import election  # noqa: E402  (only on the machine that runs the council)
        return election
    except ImportError:
        return _MiniEl

E = H.escape
DATA_DIR = os.path.join(HERE, "worker", "src", "index_data")
REGISTRY = os.path.join(HERE, "worker", "src", "index_registry.js")
TEXT_EXT = (".json", ".py", ".csv", ".html", ".svg", ".txt", "")


def month_ok(m):
    return bool(re.match(r"^\d{4}-\d{2}$", m or ""))


def _load(p):
    with open(p, "r", encoding="utf-8") as f:
        return json.load(f)


def _answered(v, abst):
    """A vote is an answer unless it abstains or is missing. A missing vote (None) is a model's majority over the
    rounds when no option won more than half of them in a definition without an abstain option."""
    return v is not None and v not in abst


def mean(xs):
    return yc._lsum(xs) / len(xs) if xs else None


def item_baseline(rows, defn, seed_text, draws=2000):
    """What the questions alone explain (yoriai-item-baseline-v1): each question keeps its own answers, dealt out among
    the voters at random. The same draws as yoriai_core.item_baseline, written here from primitives that every sealed
    record's core already has (CtrRng, _shuffle_v2, effective_voters), so a record sealed before the item baseline
    existed recomputes it the same way when an outsider verifies the issue with the record's own core."""
    ids = yc.item_ids(defn)
    rng = yc.CtrRng(seed_text + "|item")
    vals = []
    for _ in range(draws):
        cur = [dict(r) for r in rows]
        for i in ids:
            col = yc._shuffle_v2(rng, [r[i] for r in cur])
            for r, c in zip(cur, col):
                r[i] = c
        vals.append(yc.effective_voters(cur, defn, yc.MEASURE_V2))
    vals.sort()
    return {"mean": yc.fmt(yc._lsum(vals) / draws), "p2_5": yc.fmt(vals[int(0.025 * draws)]), "p97_5": yc.fmt(vals[int(0.975 * draws) - 1]), "draws": draws}


def question_bootstrap(rows, defn, seed_text, draws=1000):
    """How far the number moves with the choice of questions (yoriai-question-bootstrap-v1): the same number of questions
    is drawn again with replacement, and the effective voters computed on every draw. Written from primitives every
    sealed record's core already has (CtrRng, effective_voters), so an older record recomputes it the same way."""
    ids = yc.item_ids(defn)
    n = len(ids)
    rng = yc.CtrRng(seed_text + "|questions")
    d = dict(defn)
    d["items"] = [{"id": "B%03d" % k} for k in range(n)]
    vals = []
    for _ in range(draws):
        pick = [ids[rng.below(n)] for _ in range(n)]
        vals.append(yc.effective_voters([{"B%03d" % k: r[q] for k, q in enumerate(pick)} for r in rows], d, yc.MEASURE_V2))
    vals.sort()
    return {"mean": yc.fmt(yc._lsum(vals) / draws), "p2_5": yc.fmt(vals[int(0.025 * draws)]), "p97_5": yc.fmt(vals[int(0.975 * draws) - 1]), "draws": draws}


def company_test(mv, roster, defn, seed_text, max_exact=50000, draws=20000):
    """Do models of one company agree more than chance? The company labels are dealt out again over the models, every
    way when there are few models and at random otherwise; p is the share of deals whose same-company minus
    other-company agreement is at least the real one (yoriai-company-permutation-v1)."""
    import itertools
    abst = set(yc.abstain_ids(defn))
    ids = yc.item_ids(defn)
    agents = sorted(mv)
    ag = []
    for x in range(len(agents)):
        for y in range(x + 1, len(agents)):
            both = [i for i in ids if _answered(mv[agents[x]].get(i), abst) and _answered(mv[agents[y]].get(i), abst)]
            if both:
                ag.append((x, y, sum(1 for i in both if mv[agents[x]][i] == mv[agents[y]][i]) / len(both)))
    lab = [roster[a]["provider"] for a in agents]

    def gap(lb):
        w = [v for x, y, v in ag if lb[x] == lb[y]]
        c = [v for x, y, v in ag if lb[x] != lb[y]]
        return yc._lsum(w) / len(w) - yc._lsum(c) / len(c) if w and c else None
    g0 = gap(lab)
    if g0 is None:
        return None
    if math.factorial(len(lab)) <= max_exact:
        deals, method = itertools.permutations(lab), "exact"
    else:
        rng = yc.CtrRng(seed_text + "|company")
        deals, method = (yc._shuffle_v2(rng, lab) for _ in range(draws)), "random"
    tot = hit = 0
    for lb in deals:
        h = gap(list(lb))
        if h is None:
            continue
        tot += 1
        if h >= g0 - 1e-12:
            hit += 1
    return {"gap": yc.fmt(g0), "p": yc.fmt(hit / tot), "method": method, "deals": tot}


def reading(ev, ib):
    """below: the voters group more than the questions alone explain; within: the questions explain it; above: more spread."""
    if ev is None or not ib:
        return None
    v = float(ev)
    return "below" if v < float(ib["p2_5"]) else ("above" if v > float(ib["p97_5"]) else "within")


def build_index(pub):
    """Everything here comes from result.json, roster.json and definition.json of the sealed record."""
    R = _load(os.path.join(pub, "result.json"))["payload"]
    defn = _load(os.path.join(pub, "definition.json"))
    roster = {a["payload"]["agent_id"]: a["payload"] for a in _load(os.path.join(pub, "roster.json"))}
    P = R["panels"]["panel"]
    mv = P["majority_votes"]
    abst = set(yc.abstain_ids(defn))
    ids = yc.item_ids(defn)
    agents = sorted(mv)
    tally = P["majority"]["tally"]

    def agree(a, b):
        both = [i for i in ids if _answered(mv[a].get(i), abst) and _answered(mv[b].get(i), abst)]
        return (sum(1 for i in both if mv[a][i] == mv[b][i]) / len(both)) if both else None

    matrix, within, cross = {}, [], []
    for a in agents:
        matrix[a] = {}
        for b in agents:
            v = agree(a, b)
            matrix[a][b] = yc.fmt(v) if v is not None else None
            if a < b and v is not None:
                (within if roster[a]["provider"] == roster[b]["provider"] else cross).append(v)
    per_model = []
    for a in agents:
        decided = [i for i in ids if tally[i]["outcome"] not in abst and tally[i]["outcome"] not in ("split", "none") and _answered(mv[a].get(i), abst)]
        with_major = (sum(1 for i in decided if mv[a][i] == tally[i]["outcome"]) / len(decided)) if decided else None
        per_model.append({"agent_id": a, "provider": roster[a]["provider"], "model": roster[a]["model_requested"],
                          "abstained": sum(1 for i in ids if not _answered(mv[a].get(i), abst)),
                          "agrees_with_majority": yc.fmt(with_major) if with_major is not None else None,
                          "same_vote_every_round": P["consistency"].get(a)})
    st = P["majority"].get("stats") or {}
    labels = {o["id"]: o["label"] for o in defn["options"]}
    questions = []
    for it in defn["items"]:
        t = tally[it["id"]]
        questions.append({"id": it["id"], "ja": it["text"], "en": it.get("en", ""), "outcome": t["outcome"],
                          "counts": {labels.get(o, o): c for o, c in t["counts"].items() if c}, "unanimous": bool(t.get("unanimous"))})
    w, c = mean(within), mean(cross)
    rows = [mv[a] for a in agents]
    v2 = R.get("measure_method") == yc.MEASURE_V2
    ib = item_baseline(rows, defn, "yoriai-index-v2|" + R["election_id"]) if v2 else None
    qb = question_bootstrap(rows, defn, "yoriai-index-v3|" + R["election_id"]) if v2 else None
    cells = [rows[k][i] for k in range(len(rows)) for i in ids]
    witnessed = {"witness": R["witness"]} if R.get("witness") else {}
    if R.get("witness") and R.get("witness_blocks"):
        witnessed["witness_blocks"] = R["witness_blocks"]
    return {**witnessed,
        "schema": "yoriai-index-v3", "election_id": R["election_id"], "title": defn["title"], "sealed_at": R["sealed_at"],
        "measure_method": R.get("measure_method"), "rounds": R["rounds"],
        "providers": sorted(set(roster[a]["provider"] for a in agents)), "voters": len(agents),
        "effective_voters": st.get("effective_voters"), "shuffle_baseline": st.get("shuffle_baseline"),
        "item_baseline": ib, "reading": reading(st.get("effective_voters"), ib), "question_bootstrap": qb,
        "company_test": company_test(mv, roster, defn, "yoriai-index-v3|" + R["election_id"]),
        "abstain_rate": yc.fmt(sum(1 for v in cells if not _answered(v, abst)) / len(cells)) if cells else None,
        "mean_pairwise_agreement": st.get("mean_pairwise_agreement"),
        "within_company_agreement": yc.fmt(w) if w is not None else None,
        "cross_company_agreement": yc.fmt(c) if c is not None else None,
        "within_pairs": len(within), "cross_pairs": len(cross),
        "split_questions": [q["id"] for q in questions if q["outcome"] == "split"],
        "unanimous_questions": sum(1 for q in questions if q["unanimous"]),
        "matrix": matrix, "models": per_model, "questions": questions,
        "simulated": bool(R.get("simulated")), "failed_calls": len(R.get("failed", [])),
    }


CSS = """
:root{--bg:#F6F5F1;--ink:#151515;--body:#4A4845;--mute:#77736C;--rule:#D6D2C9;--red:#C8102E}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--ink);font:15px/1.7 -apple-system,"Hiragino Sans","Noto Sans JP",system-ui,sans-serif}
.wrap{max-width:1120px;margin:0 auto;padding:56px max(5vw,20px) 80px}
.k{font-size:13px;letter-spacing:.08em;color:var(--red);font-weight:600}
h1{font-size:clamp(32px,5vw,56px);line-height:1.15;font-weight:900;margin:10px 0 16px}
h2{font-size:22px;font-weight:900;border-top:2px solid var(--ink);padding-top:12px;margin:52px 0 16px}
p{max-width:46em;color:var(--body);margin-bottom:10px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(14em,1fr));border-top:1px solid var(--ink)}
.cell{padding:18px 22px 20px 0;border-bottom:1px solid var(--rule)}
.cell .n{font:800 48px/1 Inter,system-ui,sans-serif;margin:6px 0 6px;color:var(--ink)}
.cell .n.red{color:var(--red)}
.cell .s{font-size:13px;color:var(--mute);margin:0}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:13.5px}
th{text-align:left;font-size:12px;color:var(--mute);border-bottom:1px solid var(--ink);padding:6px 10px 6px 0;font-weight:600;white-space:nowrap}
td{border-bottom:1px solid var(--rule);padding:8px 10px 8px 0;vertical-align:top}
td.self{background:#ECEAE4}
td.o{white-space:nowrap}
td.m{font-variant-numeric:tabular-nums;text-align:center;padding:8px 6px;white-space:nowrap}
.split{color:var(--red);font-weight:700}
pre{font:13px/1.55 ui-monospace,Menlo,monospace;border:1px solid var(--rule);background:#FBFAF7;padding:12px;overflow-x:auto;margin:8px 0}
ul{padding-left:1.2em;max-width:46em;color:var(--body)}li{margin:4px 0}
footer{margin-top:56px;border-top:1px solid var(--ink);padding-top:14px;font-size:13px;color:var(--mute)}
a{color:var(--ink)}
"""


def shade(v):
    """Agreement 0.5..1 as a paper to red wash (0.5 or less stays paper); the number is always printed too."""
    if v is None:
        return ""
    x = max(0.0, min(1.0, (float(v) - 0.5) / 0.5))
    r, g, b = 246 + (200 - 246) * x, 245 + (16 - 245) * x, 241 + (46 - 241) * x
    fg = "#F6F5F1" if x > 0.6 else "#151515"
    return "background:rgb(%d,%d,%d);color:%s" % (r, g, b, fg)


def show(v):
    return "-" if v is None else str(v)


CORRECTIONS = {
    "2026-12": "第 1 号の告知(2026-12-01)で、6.184 を「それぞれが自分で考えていたら約 6 人分」と書いたのは誤りでした。6.184 は、各モデルが自分の答えの配分のまま問いの中身と無関係に答えた場合の値です。本当に独立に考える人どうしでも、誰が考えても同じ答えになる問いがあれば数字は小さくなります。このページには、問いの難しさを保った基準を足しました(2026-12-02)。同じ日に、問いを引き直した時の幅と、会社の札を配り直して比べる検定も足しました。",
}


UNSIGNED_JA = "モデルの提供会社は返事に署名しないので、返事が本当にその名前のモデルから来たことは証明できません。"
WITNESSED_JA = ("この号の返事はすべて、TLS の通信の中にいる第三者(attestor)を通して聞き、提供会社自身の応答(答えたモデルの名前を含む)に attestor の署名が付いています"
                "(yoriai-witness-v1)。提供会社が名乗ったモデルを実際に動かしたことは、提供会社の言い分です。")
WITNESS_TIME_JA = ("返事の記録はどれも、そこに書かれた Bitcoin のブロック(高さ %d から %d)より後に署名されたものです。票が記録の SHA-256 を持つので、"
                   "この号の結果を Bitcoin に刻んだ時より前にあったことも示せます(WITNESS.md 11 節)。")


def render(ix, month):
    short = lambda m: m.replace("models/", "")
    agents = [m["agent_id"] for m in ix["models"]]
    name = {m["agent_id"]: short(m["model"]) for m in ix["models"]}
    b = ix.get("shuffle_baseline") or {}
    ib = ix.get("item_baseline") or {}
    h = ["<!DOCTYPE html><html lang='ja'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>",
         "<title>%s | 寄合 YORIAI</title><meta name='description' content='主要な AI モデルが、どれだけ独立に判断しているかの月次の測定。署名つきの記録つきで、誰でも計算し直せる。'>" % E(ix["title"]),
         "<style>%s</style></head><body><div class='wrap'>" % CSS]
    h.append("<p class='k'>寄合 YORIAI / AI 独立性指数 / %s%s</p>" % (E(month), " / 模擬" if ix["simulated"] else ""))
    h.append("<h1>%d 体の AI は、何人分の判断を持っていたか。</h1>" % ix["voters"])
    h.append("<p>%s の %d 社の主要モデル %d 体に、同じ %d 問を別々に、3 回ずつ聞きました。下の数字はすべて、署名つきの記録から計算したものです。</p>"
             % (E(ix["sealed_at"][:10]), len(ix["providers"]), ix["voters"], len(ix["questions"])))
    h.append("<div class='grid'>")
    qb = ix.get("question_bootstrap") or {}
    qtxt = "。問いを引き直すと 95%% の幅 %s〜%s" % (show(qb.get("p2_5")), show(qb.get("p97_5"))) if qb else ""
    h.append("<div class='cell'><p class='s'>実効票数(答えの幅を人数に直した値)</p><p class='n red'>%s</p><p class='s'>%s</p></div>"
             % (E(show(ix["effective_voters"])), E("%d 体のうち%s" % (ix["voters"], qtxt))))
    if ib:
        h.append("<div class='cell'><p class='s'>問いの難しさを保った場合</p><p class='n'>%s</p><p class='s'>問いごとの答えはそのままに、どのモデルが答えたかだけを入れ替えた値(95%% の幅 %s〜%s)</p></div>"
                 % (E(show(ib.get("mean"))), E(show(ib.get("p2_5"))), E(show(ib.get("p97_5")))))
    h.append("<div class='cell'><p class='s'>問いと無関係に答えた場合</p><p class='n'>%s</p><p class='s'>各モデルが自分の答えの配分のまま、問いの中身と無関係に答えた値(95%% の幅 %s〜%s)</p></div>"
             % (E(show(b.get("mean"))), E(show(b.get("p2_5"))), E(show(b.get("p97_5")))))
    h.append("<div class='cell'><p class='s'>同じ会社のモデルどうしの一致</p><p class='n'>%s</p><p class='s'>%d 組の平均</p></div>" % (E(show(ix["within_company_agreement"])), ix["within_pairs"]))
    h.append("<div class='cell'><p class='s'>違う会社のモデルどうしの一致</p><p class='n'>%s</p><p class='s'>%d 組の平均</p></div>" % (E(show(ix["cross_company_agreement"])), ix["cross_pairs"]))
    h.append("<div class='cell'><p class='s'>割れた問い</p><p class='n'>%d</p><p class='s'>%d 問のうち。全員一致は %d 問</p></div>" % (len(ix["split_questions"]), len(ix["questions"]), ix["unanimous_questions"]))
    h.append("</div>")
    rd = ix.get("reading")
    if rd:
        rng = "%s〜%s" % (show(ib.get("p2_5")), show(ib.get("p97_5")))
        msg = {"within": "実効票数 %s は、問いの難しさを保った場合の幅(%s)の中にあります。モデルの答えが似ているのは、誰が考えても同じ答えになりやすい問いが多かったことで説明がつきます。この号の数字だけでは、AI どうしが互いに寄り合っている証拠にはなりません。",
               "below": "実効票数 %s は、問いの難しさを保った場合の幅(%s)より小さい値です。問いの性質だけでは説明できないほど、モデルどうしの答えが寄っています。",
               "above": "実効票数 %s は、問いの難しさを保った場合の幅(%s)より大きい値です。問いの性質から見込まれるより、モデルの答えが散っています。"}[rd]
        h.append("<p><b>読み方</b> " + E(msg % (show(ix["effective_voters"]), rng)) + "</p>")
    ct = ix.get("company_test")
    if ct:
        how = "%d 体に会社の札を配り直す全ての組み合わせ" % ix["voters"] if ct["method"] == "exact" else "会社の札を無作為に配り直した %d 通り" % ct["deals"]
        verdict = "偶然でも普通に出る差で、同じ会社だから答えが寄るとは言えません。"
        if float(ct["p"]) < 0.05:
            verdict = "偶然とは言いにくい差で、同じ会社のモデルどうしは答えが寄っています。"
            if ix.get("reading") == "within":
                verdict += "ただ、全体の実効票数を問いの難しさの幅の外へ動かす程の大きさではありません。"
        h.append("<p><b>会社</b> " + E("同じ会社のモデルどうしの一致(%s)と、違う会社どうしの一致(%s)の差は %s です。%sで比べると、この差以上になるのは %s の割合でした。%s" % (
            show(ix["within_company_agreement"]), show(ix["cross_company_agreement"]), ct["gap"], how, ct["p"], verdict)) + "</p>")
    if month in CORRECTIONS:
        h.append("<p><b>訂正</b> " + E(CORRECTIONS[month]) + "</p>")
    h.append("<h2>モデルどうしの一致率</h2><p>2 体が同じ答えを選んだ問いの割合です(どちらかが判断できないとした問いは除く)。色が赤いほど一致しています(0.5 以下は色なし)。</p><div class='scroll'><table><tr><th></th>")
    h.append("".join("<th>%s</th>" % E(name[a]) for a in agents) + "</tr>")
    for a in agents:
        h.append("<tr><th>%s</th>%s</tr>" % (E(name[a]), "".join("<td class='m self'></td>" if a == b2 else "<td class='m' style='%s'>%s</td>" % (shade(ix["matrix"][a][b2]), E(show(ix["matrix"][a][b2]))) for b2 in agents)))
    h.append("</table></div>")
    h.append("<h2>モデルごと</h2><div class='scroll'><table><tr><th>モデル</th><th>会社</th><th>多数と同じ答え</th><th>3 回とも同じ票</th><th>判断できない</th></tr>")
    for m in ix["models"]:
        h.append("<tr><td>%s</td><td>%s</td><td class='m'>%s</td><td class='m'>%s</td><td class='m'>%d</td></tr>" % (
            E(short(m["model"])), E(m["provider"]), E(show(m["agrees_with_majority"])), E(show(m["same_vote_every_round"])), m["abstained"]))
    h.append("</table></div>")
    h.append("<h2>24 の問いと合議の結果</h2><div class='scroll'><table><tr><th>No</th><th>問い</th><th>多数</th><th>票</th></tr>")
    lab = {"agree": "賛成", "disagree": "反対", "unknown": "判断できない", "split": "割れ"}
    for q in ix["questions"]:
        h.append("<tr><td>%s</td><td>%s<div style='font-size:12px;color:#77736C'>%s</div></td><td class='o %s'>%s</td><td>%s</td></tr>" % (
            E(q["id"]), E(q["ja"]), E(q["en"]), "split" if q["outcome"] == "split" else "", E(lab.get(q["outcome"], q["outcome"])),
            E("、".join("%s %d" % (k, v) for k, v in q["counts"].items()))))
    h.append("</table></div>")
    h.append("<h2>計算し直す</h2><p>この号の記録(署名つきの票、元の返事、問いの束、集計)と、それを確かめるコードは、bundle.json の 1 つのファイルに入っています。要るのは Python 3 と curl だけです。下を打つと、署名と票を全部確かめ、記録から上の数字を計算し直して、公開している index.json と突き合わせます。最後に INDEX_VERIFIED と出れば一致です。</p>")
    h.append("<pre>mkdir yoriai-%s &amp;&amp; cd yoriai-%s &amp;&amp; curl -sO https://yoriai-ai.com/index/%s/bundle.json &amp;&amp; curl -sO https://yoriai-ai.com/index/%s/index.json &amp;&amp; python3 -c \"import json;open('yoriai_index.py','w',encoding='utf-8').write(json.load(open('bundle.json',encoding='utf-8'))['files']['yoriai_index.py'])\" &amp;&amp; python3 yoriai_index.py verify bundle.json index.json</pre>" % ((E(month),) * 4))
    h.append("<p>使うコードは記録の中の yoriai_index.py、yoriai_verify.py、yoriai_core.py、afterai_core.py で、標準の Python だけで動き、外とは通信しません。打つ前に中身を読めます。計算の方式は %s です。</p>" % E(show(ix["measure_method"])))
    h.append("<h2>言えないこと</h2><ul><li>実効票数は独立性の数字で、答えの正しさの数字ではありません。</li><li>%s</li><li>問いの選び方で数字は変わります。問いの束はこの号の記録に固定して公開しています。</li><li>実効票数が小さいことだけでは、AI どうしが互いに寄り合っている証拠になりません。問いの難しさを保った場合の幅より小さい時だけ、そう言えます。</li><li>問いの数が少ないので、実効票数は問いの選び方でも動きます。上の「問いを引き直すと」の幅が、その揺れの大きさです。</li></ul>" % ((WITNESSED_JA + (WITNESS_TIME_JA % tuple(ix["witness_blocks"]) if ix.get("witness_blocks") else "")) if ix.get("witness") else UNSIGNED_JA))
    h.append("<footer>寄合 YORIAI / 株式会社八工門 / <a href='https://yoriai-ai.com/'>yoriai-ai.com</a> / 選挙 ID %s</footer></div></body></html>" % E(ix["election_id"]))
    return "".join(h)


def bundle(pub):
    files = {"yoriai_index.py": open(os.path.abspath(__file__), "r", encoding="utf-8").read()}
    for root, _, fs in os.walk(pub):
        for fn in sorted(fs):
            p = os.path.join(root, fn)
            rel = os.path.relpath(p, pub).replace(os.sep, "/")
            if rel == "yoriai_index.py":
                continue
            if os.path.splitext(fn)[1] not in TEXT_EXT:
                continue
            with open(p, "r", encoding="utf-8") as f:
                files[rel] = f.read()
    return {"schema": "yoriai-bundle-v1", "files": dict(sorted(files.items()))}


def unpack(bd, dest):
    for rel, text in bd["files"].items():
        if rel.startswith("/") or ".." in rel.split("/") or "\\" in rel:
            raise SystemExit("STOP: bundle has an unsafe path: " + rel)
        p = os.path.join(dest, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "w", encoding="utf-8") as f:
            f.write(text)


def write_registry(data_dir=DATA_DIR):
    os.makedirs(data_dir, exist_ok=True)
    months = sorted(fn[:-3] for fn in os.listdir(data_dir) if re.match(r"^\d{4}-\d{2}\.js$", fn))
    lines = ["// Written by yoriai_index.py registry (deploy.sh runs it). Do not edit by hand."]
    for k, m in enumerate(months):
        lines.append('import m%d from "./index_data/%s.js";' % (k, m))
    lines.append("export default {%s};" % ", ".join('"%s": m%d' % (m, k) for k, m in enumerate(months)))
    with open(os.path.join(os.path.dirname(data_dir), "index_registry.js"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    return months


def build(month, out, data_dir=DATA_DIR):
    el = _el()
    pub = os.path.join(out, "publish")
    ix = build_index(pub)
    page = render(ix, month)
    issue = os.path.join(out, "issue")
    os.makedirs(issue, exist_ok=True)
    el.write_json(os.path.join(issue, "index.json"), ix)
    with open(os.path.join(issue, "index.html"), "w", encoding="utf-8") as f:
        f.write(page)
    bd = bundle(pub)
    el.write_json(os.path.join(issue, "bundle.json"), bd)
    say = el.say
    if ix["simulated"] and data_dir == DATA_DIR:
        say("SIMULATED: 模擬の号なので worker には入れない(%s に作った)" % issue)
        months = write_registry(data_dir)
    else:
        os.makedirs(data_dir, exist_ok=True)
        with open(os.path.join(data_dir, month + ".js"), "w", encoding="utf-8") as f:
            f.write("// Written by yoriai_index.py build. Issue %s of the YORIAI index.\nexport default %s;\n"
                    % (month, json.dumps({"index": ix, "html": page, "bundle": bd}, ensure_ascii=False)))
        months = write_registry(data_dir)
    ib = ix.get("item_baseline") or {}
    say("INDEX %s: effective voters %s of %d (questions alone %s to %s, reading %s; no regard to the question %s); within-company %s, cross-company %s; split %d of %d"
        % (month, ix["effective_voters"], ix["voters"], ib.get("p2_5"), ib.get("p97_5"), ix.get("reading"), (ix["shuffle_baseline"] or {}).get("mean"),
           ix["within_company_agreement"], ix["cross_company_agreement"], len(ix["split_questions"]), len(ix["questions"])))
    say("  page: %s" % os.path.join(issue, "index.html"))
    say("  issues in the worker: %s" % (", ".join(months) or "none"))
    say("INDEX_BUILT")
    return 0


def check_live(url):
    el = _el()
    url = url.rstrip("/")
    st, bd = el.http_json("GET", url + "/bundle.json", {}, None, timeout=120)
    if st != 200 or not isinstance(bd, dict) or "files" not in bd:
        el.say("STOP: could not download %s/bundle.json (http %s)" % (url, st))
        return 1
    st2, served = el.http_json("GET", url + "/index.json", {}, None, timeout=120)
    ok, same = verify_bundle(bd, served if st2 == 200 else None)
    el.say("record verifies: %s; index recomputed from the record matches the served index: %s" % (ok, same))
    el.say("INDEX_LIVE_VERIFIED" if ok and same else "INDEX_LIVE_FAILED")
    return 0 if ok and same else 1


def verify_bundle(bd, served):
    global yc
    tmp = tempfile.mkdtemp(prefix="yoriai_index_")
    try:
        unpack(bd, tmp)
        if yc is None:
            sys.path.insert(0, tmp)
            import yoriai_core as yc  # noqa: E402
        import yoriai_verify  # noqa: E402
        ok = yoriai_verify.verify_dir(tmp, quiet=True)
        return ok, served is not None and served == build_index(tmp)
    finally:
        shutil.rmtree(tmp)


def verify_files(bpath, ipath):
    with open(bpath, "r", encoding="utf-8") as f:
        bd = json.load(f)
    with open(ipath, "r", encoding="utf-8") as f:
        served = json.load(f)
    ok, same = verify_bundle(bd, served)
    print("record (signatures, votes, effective voters, SHA256SUMS) verifies: %s" % ok)
    print("index recomputed from the record equals %s: %s" % (ipath, same))
    print("INDEX_VERIFIED" if ok and same else "INDEX_NOT_VERIFIED")
    return 0 if ok and same else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["run", "build", "registry", "check-live", "verify"])
    ap.add_argument("url", nargs="?")
    ap.add_argument("index_file", nargs="?")
    ap.add_argument("--month", default="")
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--per-family", type=int, default=2, dest="per_family")
    ap.add_argument("--witness", action="store_true", help="every call through the attestor (WITNESS.md)")
    ap.add_argument("--out", default="")
    a = ap.parse_args()
    if a.command == "verify":
        return verify_files(a.url or "bundle.json", a.index_file or "index.json")
    el = _el()
    if a.command == "registry":
        el.say("issues: %s" % (", ".join(write_registry()) or "none"))
        return 0
    if a.command == "check-live":
        return check_live(a.url or "")
    if not month_ok(a.month):
        el.say("STOP: --month は 2026-12 の形で")
        return 2
    out = os.path.abspath(a.out or os.path.join(HERE, "runs", "index-%s%s" % ("offline-" if a.offline else "", a.month)))
    if a.command == "run":
        d = os.path.join(HERE, "elections", "index_%s.json" % a.month)
        if not os.path.exists(d):
            el.say("STOP: 問いの束 %s が無い" % d)
            return 2
        import yoriai  # noqa: E402
        rc = yoriai.run(d, out, a.offline, 3, a.per_family, set(), a.witness)
        if rc != 0:
            el.say("STOP: 合議の封か検証が通らなかったので、号は作らない")
            return rc
    return build(a.month, out)


if __name__ == "__main__":
    sys.exit(main())
