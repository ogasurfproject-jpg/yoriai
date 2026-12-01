"""YORIAI report page, read only from the signed files in the publish folder."""
import html
import json
import os

E = html.escape

CSS = """
:root{--ink:#111;--mute:#5c5c5c;--rule:#d9d9d9;--red:#c8102e;--bg:#fff;--wash:#f5f5f5}
*{box-sizing:border-box;margin:0;padding:0;min-width:0}
body{background:var(--bg);color:var(--ink);font:15px/1.65 -apple-system,"Hiragino Sans","Noto Sans JP",system-ui,sans-serif}
.wrap{max-width:1120px;margin:0 auto;padding:48px max(5vw,16px) 88px}
.k{font-size:12px;color:var(--mute)}
h1{font-size:clamp(26px,3.6vw,38px);line-height:1.2;font-weight:700;margin:10px 0 14px;letter-spacing:-.01em}
h2{font-size:18px;font-weight:700;border-top:2px solid var(--ink);padding-top:10px;margin:44px 0 14px}
p{max-width:46em;margin:0 0 10px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(13em,1fr));border-top:1px solid var(--ink);margin-top:18px}
.cell{padding:14px 18px 16px 0;border-bottom:1px solid var(--rule)}
.num{font:700 36px/1.1 Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums;margin:6px 0 4px;white-space:nowrap}
.num.red{color:var(--red)}
.sub{font-size:13px;color:var(--mute)}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse;font-size:13.5px}
th{text-align:left;font-weight:600;font-size:12px;color:var(--mute);border-bottom:1px solid var(--ink);padding:8px 10px 8px 0;white-space:nowrap}
td{border-bottom:1px solid var(--rule);padding:10px 10px 10px 0;vertical-align:top}
td.n{font-variant-numeric:tabular-nums;white-space:nowrap}
tr.attn td:first-child{border-left:3px solid var(--red);padding-left:8px}
.out{font-weight:700;white-space:nowrap}
.out.alert{color:var(--red)}
.why{font-size:12.5px;color:var(--mute);margin-top:4px}
.why b{color:var(--ink);font-weight:600}
code,pre{font-family:ui-monospace,Menlo,monospace;font-size:12.5px}
pre{border:1px solid var(--rule);padding:12px 14px;overflow-x:auto;margin:8px 0}
.hash{word-break:break-all;font-family:ui-monospace,Menlo,monospace;font-size:12px}
ul{padding-left:1.2em;max-width:46em}li{margin:4px 0}
@media(max-width:640px){table{font-size:12.5px}}
"""


def _yen(s):
    digits = "".join(ch for ch in str(s) if ch.isdigit())
    return int(digits) if digits and ("円" in str(s) or str(s).strip().isdigit()) else None


def item_amounts(defn):
    """Amount per item: the item's own "amount", else its display value labelled 金額.
    An item whose amount equals the sum of all the others is the total and is left out of the sums."""
    am = {}
    for it in defn["items"]:
        v = it.get("amount")
        if v is None:
            v = next((_yen(dv["value"]) for dv in (it.get("display") or []) if dv["label"] == "金額"), None)
        if isinstance(v, int) and v >= 0:
            am[it["id"]] = v
    totals = set(i for i in am if am[i] > 0 and am[i] == sum(x for j, x in am.items() if j != i))
    totals |= set(it["id"] for it in defn["items"] if it.get("is_total"))
    return {i: v for i, v in am.items() if i not in totals}


def _no_votes(st):
    try:
        return float(st.get("effective_voters", "0")) == 0.0
    except (TypeError, ValueError):
        return True


def _load(p):
    with open(p, "r", encoding="utf-8") as f:
        return json.load(f)


def write_report(pub):
    defn = _load(os.path.join(pub, "definition.json"))
    keys = _load(os.path.join(pub, "keys.json"))
    R = _load(os.path.join(pub, "result.json"))["payload"]
    roster = {a["payload"]["agent_id"]: a["payload"] for a in _load(os.path.join(pub, "roster.json"))}
    ballots = {}
    for fn in sorted(os.listdir(os.path.join(pub, "ballots"))):
        if fn.endswith(".json"):
            b = _load(os.path.join(pub, "ballots", fn))["payload"]
            ballots.setdefault(b["agent_id"], {})[b["round"]] = b
    P = R["panels"]["panel"]
    labels = {o["id"]: o["label"] for o in defn["options"]}
    labels["split"] = "割れ"
    alert = set(o["id"] for o in defn["options"] if o.get("alert"))
    abst = set(o["id"] for o in defn["options"] if o.get("abstain"))
    tal = P["majority"].get("tally", {})
    st = P["majority"].get("stats") or {}
    nvoters = st.get("voters", 0)
    attn = []
    for it in defn["items"]:
        t = tal.get(it["id"], {})
        top = max([c for o, c in t.get("counts", {}).items() if o not in abst] or [0])
        if t.get("outcome") in ("split",) or t.get("outcome") in abst or (nvoters and top < nvoters * 0.75):
            attn.append(it["id"])
    out_counts = {}
    for it in defn["items"]:
        o = tal.get(it["id"], {}).get("outcome")
        out_counts[o] = out_counts.get(o, 0) + 1
    disp_cols = []
    for it in defn["items"]:
        for dv in (it.get("display") or []):
            if dv["label"] not in disp_cols:
                disp_cols.append(dv["label"])
    noun = defn.get("item_noun", "明細")
    few = len(defn["items"]) < 2
    all_same = bool(defn["items"]) and all(tal.get(it["id"], {}).get("unanimous") for it in defn["items"])
    sim = R.get("simulated")
    short = R["election_id"].split("-")[-1]
    h = ["<!DOCTYPE html><html lang='ja'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>",
         "<title>%s</title><style>%s</style></head><body><div class='wrap'>" % (E(defn["title"]), CSS)]
    h.append("<div class='k'>寄合(YORIAI) / 寄合番号 %s / %s%s</div>" % (E(short), E(R["sealed_at"][:10]), " / 模擬" if sim else ""))
    h.append("<h1>%s</h1>" % E(defn["title"]))
    if defn.get("purpose"):
        h.append("<p>%s</p>" % E(defn["purpose"]))
    h.append("<div class='grid'>")
    for o in defn["options"]:
        c = out_counts.get(o["id"], 0)
        h.append("<div class='cell'><div class='k'>多数が「%s」</div><div class='num%s'>%d</div><div class='sub'>%d 件中</div></div>"
                 % (E(o["label"]), " red" if o["id"] in alert and c else "", c, len(defn["items"])))
    h.append("<div class='cell'><div class='k'>割れた・人が確認する</div><div class='num%s'>%d</div><div class='sub'>多数が 4 分の 3 に届かない%sを含む</div></div>"
             % (" red" if attn else "", len(attn), E(noun)))
    if few:
        h.append("<div class='cell'><div class='k'>独立した判定の数(実効票数)</div><div class='num'>-</div><div class='sub'>問いが 1 つのため測れません。2 問以上の票の並びで測ります</div></div>")
    elif _no_votes(st):
        h.append("<div class='cell'><div class='k'>独立した判定の数(実効票数)</div><div class='num'>なし</div><div class='sub'>全員が「判断できない」を選んだため</div></div>")
    else:
        h.append("<div class='cell'><div class='k'>独立した判定の数(実効票数)</div><div class='num'>%s</div><div class='sub'>%d 体の AI のうち。偶然に任せた場合 %s</div></div>"
                 % (E(st.get("effective_voters", "-")), nvoters, E((st.get("shuffle_baseline") or {}).get("mean", "-"))))
    h.append("</div>")
    all_abst = bool(defn["items"]) and all(tal.get(it["id"], {}).get("outcome") in abst for it in defn["items"])
    if all_abst:
        h.append("<p style='margin-top:14px;color:var(--red);font-weight:700'>すべての%sで、AI が「判断できない」を選びました。材料が足りなかったためで、どの選択肢が正しいという意味でもありません。</p>" % E(noun))
    elif all_same and nvoters > 1:
        h.append("<p style='margin-top:14px'>%d 体の AI が、すべての%sで同じ結論を出しました。答えがはっきりしていたため、独立した判定としては 1 票分になります。全員一致は材料がはっきりしていることを示すもので、判断の正しさを保証するものではありません。</p>" % (nvoters, E(noun)))
    if R.get("status") == "awaiting_human_decision":
        h.append("<p style='margin-top:14px;color:var(--red);font-weight:700'>この合議は重要判定です。人の最終判断が記録されるまで確定ではありません。</p>")
    am = item_amounts(defn)
    if am:
        groups = {}
        for i, v in am.items():
            o = tal.get(i, {}).get("outcome")
            g = groups.setdefault(o, [0, []])
            g[0] += v
            g[1].append(i)
        order = [o["id"] for o in defn["options"] if not o.get("abstain")] + ["split"] + [o["id"] for o in defn["options"] if o.get("abstain")]
        h.append("<h2>金額で見ると</h2><p>金額の合計 %s 円を、合議の多数の結論ごとに分けました。赤の数字は、相手に確かめる価値のある金額です(注意の印が付いた結論、割れたもの、決められなかったもの)。</p><div class='grid'>" % format(sum(am.values()), ","))
        for o in order:
            if o not in groups:
                continue
            red = o in alert or o == "split" or o in abst
            h.append("<div class='cell'><div class='k'>%s</div><div class='num%s'>%s 円</div><div class='sub'>%s</div></div>"
                     % (E(labels.get(o, o)), " red" if red else "", format(groups[o][0], ","), E("、".join(groups[o][1]))))
        h.append("</div>")
    if defn.get("checks"):
        h.append("<h2>計算の確かめ(AI でなく計算で)</h2><ul>%s</ul>" % "".join("<li style='color:var(--red)'>%s</li>" % E(c) for c in defn["checks"]))
    h.append("<h2>%sごとの合議</h2><div class='scroll'><table><tr><th>No</th><th>%s</th>%s<th>多数</th><th>票</th></tr>"
             % (E(noun), E(noun), "".join("<th>%s</th>" % E(c) for c in disp_cols)))
    for it in defn["items"]:
        t = tal.get(it["id"], {})
        o = t.get("outcome")
        counts = "、".join("%s %d" % (E(labels[k]), v) for k, v in t.get("counts", {}).items() if v)
        why = []
        for aid in sorted(ballots):
            mv = P["majority_votes"].get(aid, {}).get(it["id"])
            rb = next((ballots[aid][r] for r in sorted(ballots[aid]) if ballots[aid][r]["votes"].get(it["id"]) == mv), None)
            if rb is None:
                why.append("<div class='why'><b>%s(%s)</b> %d 回の票が分かれた</div>" % (E(aid), E(roster[aid]["model_requested"].replace("models/", "")), R["rounds"]))
            elif rb["reasons"].get(it["id"]):
                why.append("<div class='why'><b>%s(%s)</b> %s: %s</div>" % (E(aid), E(roster[aid]["model_requested"].replace("models/", "")), E(labels.get(mv, mv)), E(rb["reasons"][it["id"]])))
        h.append("<tr%s><td class='n'>%s</td><td>%s%s</td>%s<td class='out%s'>%s</td><td class='n'>%s</td></tr>" % (
            " class='attn'" if it["id"] in attn else "", E(it["id"]), E(it["text"]), "".join(why),
            "".join("<td class='n'>%s</td>" % E(next((dv["value"] for dv in (it.get("display") or []) if dv["label"] == c), "")) for c in disp_cols),
            " alert" if o in alert else "", E(labels.get(o, o or "-")), counts))
    h.append("</table></div><p class='sub' style='margin-top:8px'>左に赤い線のある%sは、合議が割れたか、判断できないが多数だったものです。人が確認してください。各 AI の理由は、その AI が %d 回のうち多数で選んだ票の理由です。</p>" % (E(noun), R["rounds"]))
    if any(it.get("grounded") is False for it in defn["items"]):
        h.append("<p class='sub' style='color:var(--red)'>「データなし(AI の一般知識)」の%sは、裏付けのデータが無く、各 AI の一般的な知識だけの判断です。裏付けのある%sより弱い材料として読んでください。</p>" % (E(noun), E(noun)))
    h.append("<h2>合議に入った AI</h2><div class='scroll'><table><tr><th>ID</th><th>提供者</th><th>モデル</th><th>%d 回とも同じ票</th></tr>" % R["rounds"])
    for aid in sorted(roster):
        a = roster[aid]
        h.append("<tr><td class='n'>%s</td><td>%s</td><td class='n'>%s%s</td><td class='n'>%s</td></tr>" % (
            E(aid), E(a["provider"]), E(a["model_requested"]), "".join("<div class='sub'>入れ替え前: %s</div>" % E(x["model"]) for x in a.get("model_history", [])),
            E(str(P["consistency"].get(aid, "-")))))
    h.append("</table></div>")
    if defn.get("sources"):
        h.append("<h2>材料の出典</h2><ul>%s</ul>" % "".join("<li>%s</li>" % E(s) for s in defn["sources"]))
    h.append("<h2>この記録を確かめる</h2><p>一票ずつ AI の鍵で署名し、合議の結果を選挙管理の鍵で封をしています。記録のフォルダを手元に置き、Python 3.9 以降で次を打つと、署名、元の返事と票の一致、集計、実効票数をすべて計算し直します。最後に VERIFY_ALL_PASS と出れば一致です。</p><pre>python3 yoriai_verify.py .</pre>")
    h.append("<div class='scroll'><table>")
    for k, v in (("寄合番号(選挙 ID)", R["election_id"]), ("議題の定義の sha256", R["definition_sha256"]), ("票の Merkle root", P["ballots_merkle_root"]),
                 ("所有者の公開鍵(%s)" % keys["owner"]["name"], keys["owner"]["public_key"]), ("選挙管理の公開鍵", keys["officer"]["public_key"]), ("封をした時刻(UTC)", R["sealed_at"])):
        h.append("<tr><td style='width:30%%'>%s</td><td class='hash'>%s</td></tr>" % (E(k), E(v)))
    h.append("</table></div>")
    lims = defn.get("limits") or ["AI の合議は判断の材料です。決めるのは人です。",
                                  "モデルの提供会社は返事に署名しないので、返事が本当にその名前のモデルから来たことは証明できません。",
                                  "判断できる範囲は、渡した材料の範囲に限られます。"]
    h.append("<h2>この合議で言えないこと</h2><ul>%s</ul>" % "".join("<li>%s</li>" % E(x) for x in lims))
    h.append("<p class='sub' style='margin-top:32px'>寄合(YORIAI) / 株式会社八工門</p></div></body></html>")
    with open(os.path.join(pub, "report.html"), "w", encoding="utf-8") as f:
        f.write("".join(h))


def badge_svg(result_payload):
    """A small badge for a page that shows a council's result. The numbers come from the signed result, and the verifier rebuilds it."""
    P = result_payload["panels"]["panel"]
    st = (P.get("majority") or {}).get("stats") or {}
    short = result_payload["election_id"].split("-")[-1]
    ev, n = st.get("effective_voters", "-"), st.get("voters", 0)
    n_items = len((P.get("majority") or {}).get("tally") or {})
    line = ("独立性は 2 問以上で測る" if n_items < 2 else
            "独立した判定 なし(全員が判断できない)" if _no_votes(st) else "独立した判定 %s / %d 体" % (ev, n))
    tail = " 模擬" if result_payload.get("simulated") else ""
    return ("<svg xmlns='http://www.w3.org/2000/svg' width='360' height='44' viewBox='0 0 360 44' role='img' aria-label='寄合 実効票数 %s / %d 寄合番号 %s'>"
            "<rect x='0.5' y='0.5' width='359' height='43' fill='#fff' stroke='#111'/>"
            "<rect x='0' y='0' width='4' height='44' fill='#c8102e'/>"
            "<text x='14' y='18' font-family='Helvetica,Arial,sans-serif' font-size='11' fill='#5c5c5c'>寄合 YORIAI / 寄合番号 %s%s</text>"
            "<text x='14' y='35' font-family='Helvetica,Arial,sans-serif' font-size='14' font-weight='700' fill='#111'>%s</text>"
            "<text x='346' y='35' text-anchor='end' font-family='Helvetica,Arial,sans-serif' font-size='11' fill='#5c5c5c'>yoriai_verify.py で確認</text>"
            "</svg>") % (ev, n, short, short, tail, html.escape(line))


def write_badge(pub):
    R = _load(os.path.join(pub, "result.json"))["payload"]
    with open(os.path.join(pub, "badge.svg"), "w", encoding="utf-8") as f:
        f.write(badge_svg(R))
