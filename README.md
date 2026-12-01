# YORIAI (寄合)

**How many independent judgements does your AI panel really hold?**

Teams now ask several AI models the same question and trust the answer when they agree. YORIAI measures whether that agreement is worth anything: it turns the votes of any panel (AI models, judges, reviewers) into **effective voters**, the number of independent judgements the panel actually holds, and compares it with what the same voters would score if their choices were unrelated.

Identical voters count as 1. Fully independent voters count as N.

> **Issue 1 of the AI Independence Index (2026-12):** 8 models from Anthropic, OpenAI, Google and xAI answered the same 24 questions, 3 rounds each, without seeing each other. They held **1.73** independent judgements. Two models from the same company agreed on 93% of the questions they both answered; two from different companies, on 89%.
>
> **Correction (2026-12-01):** we first wrote that, answering on their own, the same voters would hold about 6.18. That was wrong. 6.18 is what they would score if each kept its own mix of answers but answered without regard to the question. If each question keeps its own answers and they are dealt out among the eight models at random, the score is about **1.738** (95% range 1.711 to 1.755). The questions alone explain the 1.73, so Issue 1 does not show that the models depend on each other. Both baselines are computed from Issue 1's majority votes with the record's own seed, the one that gives the sealed 6.184; the commands are under [Recompute Issue 1 yourself](#recompute-issue-1-yourself).
>
> [yoriai-ai.com/index/2026-12](https://yoriai-ai.com/index/2026-12) · the full signed record is in [`index/2026-12/`](index/2026-12/)

## Use it

**MCP** (any MCP client, Streamable HTTP, no key):

```
https://yoriai-ai.com/mcp        tool: measure_effective_voters
```

Official MCP registry name: `com.yoriai-ai/yoriai`.

**HTTP**:

```bash
curl -s https://yoriai-ai.com/measure -H 'content-type: application/json' -d '{
  "votes": {
    "model-a": {"q1": "yes", "q2": "no",  "q3": "yes"},
    "model-b": {"q1": "yes", "q2": "no",  "q3": "yes"},
    "model-c": {"q1": "no",  "q2": "yes", "q3": "no"}
  }
}'
```

**Offline**, Python 3.9+ standard library only:

```bash
python3 python/yoriai_measure.py votes.json
```

**JavaScript** (Node 18+, browsers, Workers, no dependencies):

```js
import { measure } from "./js/measure.js";
measure({ votes: { a: { q1: "yes", q2: "no" }, b: { q1: "yes", q2: "no" }, c: { q1: "no", q2: "no" } } });
```

Nothing is stored. Every request is computed and forgotten.

**With known answers.** Add `"gold": {"q1": "yes", ...}` and the same call also returns each voter's accuracy, the majority's accuracy, and the Kish effective number of voters from correlated errors, the estimate used in [Kohli 2026](https://arxiv.org/abs/2605.29800). The label-free numbers do not change. One number tells you how much the panel moves together; the other, how much it is wrong together.

## Recompute Issue 1 yourself

Two files, Python 3, no network after the download:

```bash
cd index/2026-12
python3 ../../python/yoriai_index.py verify bundle.json index.json
```

It checks every signature, re-reads every vote from the raw model replies, recomputes every number, and compares the result with the published index. It ends with `INDEX_VERIFIED`. The same command runs against the live site:

```bash
python3 python/yoriai_index.py check-live https://yoriai-ai.com/index/2026-12
```

The second baseline of the correction is not in the sealed record. It comes from the record's majority votes and the record's own seed, from the repository root:

```bash
python3 -c "import json; r = json.loads(json.load(open('index/2026-12/bundle.json', encoding='utf-8'))['files']['result.json'])['payload']; json.dump({'votes': r['panels']['panel']['majority_votes'], 'options': ['agree', 'disagree'], 'seed': 'yoriai-baseline|' + r['election_id'] + '|panel|majority'}, open('majority.json', 'w'))"
python3 python/yoriai_measure.py majority.json
```

The output repeats the sealed shuffle baseline (6.184, 95% range 5.456 to 6.829), which shows that the votes and the seed are the record's, and adds the item baseline (1.738, 1.711 to 1.755).

## Implement it

[`SPEC.md`](SPEC.md) fixes the computation (`yoriai-measure-v2`) so every language gets the same digits: left-to-right sums, a SHA-256 counter-mode random stream for the two baselines, and exact three-decimal formatting. [`vectors/measure-v2.json`](vectors/measure-v2.json) holds 91 conformance vectors, 26 with known answers. On 2026-12-02 both reference implementations gave the same output as the live service (YORIAI 0.9.0) on every vector, the reading included.

```bash
python3 vectors/check_python.py     # VECTORS_PASS
node vectors/check_js.mjs           # VECTORS_PASS
```

If you write an implementation in another language and it passes the vectors, open an issue and we will list it.

## Issue 2 is fixed before it runs

The 24 questions of Issue 2 (2027-01) are in [`index/2027-01/`](index/2027-01/) with their SHA-256, published before any model is asked. The record of Issue 2 must carry the same hash, so the questions cannot be swapped after seeing the answers. Four of them repeat Issue 1, to show change over time.

## Related work

Kohli, *Nine Judges, Two Effective Votes: Correlated Errors Undermine LLM Evaluation Panels* ([arXiv:2605.29800](https://arxiv.org/abs/2605.29800), 2026) found that 9 frontier judges held about 2 independent votes on ChaosNLI, using correlated errors against human labels. YORIAI reaches the same direction without labels, keeps signed records anyone can recompute, and publishes monthly. With `gold`, YORIAI also returns the label-based estimate, so both can be read from the same ballots. A side-by-side run on ChaosNLI-MNLI is in preparation.

## What is in this repository

| Path | What |
|---|---|
| `SPEC.md` | the measurement and the record format |
| `python/yoriai_measure.py` | reference implementation (Python) |
| `js/measure.js` | reference implementation (JavaScript), the one that serves yoriai-ai.com |
| `python/yoriai_verify.py` and its core | the verifier for signed council records |
| `python/yoriai_index.py` | verify an index issue from its two files, or against the live site |
| `vectors/` | conformance vectors and the two checkers |
| `index/2026-12/` | Issue 1: `index.json` (the numbers) and `bundle.json` (the whole signed record) |
| `index/2027-01/` | Issue 2, fixed in advance: the questions and their SHA-256 |

The service that runs councils (choosing the models, putting the questions, collecting and signing the replies) is operated by Yakumo Co., Ltd. and is not part of this repository. Everything needed to check its output is.

## What it does not claim

- Effective voters measures independence, not correctness.
- Model providers do not sign their replies, so a record cannot prove which model produced a reply.
- The number depends on the questions, so each record fixes its questions.

## 日本語

寄合(YORIAI)は、AI を何台か並べて同じ問いを聞いたとき、その合議が本当は何人分の独立した判断を持っているか(実効票数)を測り、署名つきの記録として残す仕組みです。全員が同じなら 1 人分、全員が独立なら N 人分になります。

AI 独立性指数の第 1 号では、4 社 8 体の AI が持っていた判断は 1.73 人分でした。訂正(2026-12-01): 初めに「それぞれが自分で考えていたら約 6.18 人分」と書きましたが、誤りでした。6.18 は、各モデルが自分の答えの割合を保ったまま、問いと関係なく答えた場合の値です。問いごとの答えを保ったまま 8 体に配り直すと約 1.738 人分(95% の幅 1.711〜1.755)になり、1.73 は問いの性質だけで説明できます。第 1 号は、モデルどうしが互いに頼っていることを示していません。2 つの基準は、第 1 号の多数決の票に記録と同じ種(封じた 6.184 を出す種)をかけた値で、このリポジトリの参照実装(Python と JavaScript)で計算し直せます(上の Recompute Issue 1 yourself)。記録と計算のコードはこのリポジトリにあり、誰でも手元で計算し直せます。

測る口: `https://yoriai-ai.com/mcp`(MCP)、`https://yoriai-ai.com/measure`(HTTP)。測っているのは独立性で、答えの正しさではありません。

## License

Apache License 2.0. © 2026 Yakumo Co., Ltd. (株式会社八工門)

Cite as: Yakumo Co., Ltd., *YORIAI AI Independence Index, Issue 1 (2026-12)*, https://yoriai-ai.com/index/2026-12. See [`CITATION.cff`](CITATION.cff).
