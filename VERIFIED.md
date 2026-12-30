# Checked by others

YORIAI's records are meant to be checked by people who do not trust YORIAI. This file lists every independent check we know of: who ran what, when, and what it gave. Python 3.9 or later and Node 20 or later are enough; nothing here needs an account, a key or a payment.

## Three checks, about ten minutes

From a fresh clone of this repository:

```bash
# 1. The conformance vectors, in both reference implementations (measurement, log, witness records)
python3 vectors/check_python.py      # VECTORS_PASS
node vectors/check_js.mjs            # VECTORS_PASS

# 2. A council of four models from four companies, every counted reply checked against the
#    provider's own TLS answer, signed by Reclaim Protocol's attestor (WITNESS.md)
python3 python/yoriai_verify.py records/witnessed-council-20261204/publish      # VERIFY_ALL_PASS

# 3. A receipt from the live measurement log: the answer computed again, the witness report
#    computed again, and the log's anchor in Bitcoin found without asking YORIAI (LOG.md)
python3 python/yoriai_log.py verify log/witness-receipt/answer.json \
  --request log/witness-receipt/request.json --live https://yoriai-ai.com      # RECEIPT_VERIFIED
```

Each command ends with the word in the comment when the check holds. Check 3 asks the OpenTimestamps calendars and two public block explorers (mempool.space and blockstream.info); it should report the anchor in Bitcoin block 978741.

Going further:

- Write a checker in another language from [`WITNESS.md`](WITNESS.md) or [`LOG.md`](LOG.md) alone, and run it on `vectors/witness-v1.json` or `vectors/log-v1.json`. A disagreement is a finding: either your reading of the text, or the text itself, is wrong.
- Try to make a record that `python/yoriai_witness.py` or `js/witness.js` accepts and should not.

## One small piece, about a minute

One signed answer of a small open model is cut into 13,153 pieces ([`pieces/`](pieces/)). Open [pieces.yoriai-ai.com](https://pieces.yoriai-ai.com) on a phone or a computer and press the button: your device does one piece again and compares it to the last bit. In a terminal with Node 20 or later, `npx yoriai pieces 1 --tell` does the same. Those that people told us about are [listed below](#pieces-done-on-other-peoples-devices).

## How to report

Reply on [issue #4](https://github.com/ogasurfproject-jpg/yoriai/issues/4), or open a new issue in this repository, with the commit you checked out, your operating system, Python and Node versions, and the last lines each command printed. A failed check is as welcome as a passing one. With your permission we add a row below and keep your report linked.

## Checks so far

| Date | Who | What was checked | Result | Report |
|---|---|---|---|---|
| 2026-12-02 | Federico Blanco Sánchez-Llanos | The ChaosNLI-MNLI comparison | found two points; both fixed in `yoriai-compare-v3` | [Corrections](records/compare-chaosnli-mnli-60-std/README.md#corrections) |
| 2026-12-04 | Federico Blanco Sánchez-Llanos | The three checks above, from a fresh clone at `783adb4`, each script read before it ran (Linux 6.8.0, Python 3.12.3 with `-I`, Node 22.23.3) | all three hold: 111, 424 and 72 vectors in Python and in JavaScript; the witnessed council `VERIFY_ALL_PASS`; the live receipt `RECEIPT_VERIFIED`, made after Bitcoin block 978738 and anchored in block 978741. His note: check 2 confirms the record against the attestor addresses pinned in `witness/attestors.json`, and the trust left in the attestor is the one [`WITNESS.md`](WITNESS.md) already names | [issue #4](https://github.com/ogasurfproject-jpg/yoriai/issues/4#issuecomment-7417214315) |

## Pieces done on other people's devices

A row here says that somebody who is not us did a piece again on a device of their own and got the recorded bits, or did not. It does not say that the model or its answer is right.

To be listed, copy the line the page shows after the result (or the last lines of the command) into a reply to [issue #9](https://github.com/ogasurfproject-jpg/yoriai/issues/9), or send it to whichever of us showed you the page, and say which name we may show, or none. We then do your mark again (`npx yoriai pieces --mark NUMBER`, and so can you) and add the row. A piece that did not come out, or a page that stopped, is the report we would learn the most from.

What leaves your device is a mark for the public list: the number of the piece, whether it came out, 16 random bytes and a fingerprint, without a name. The command sends that only with `--tell`. What the page's own requests show to its host and to Hugging Face is what any web page shows.

Not counted here: our own devices and those of our companies' people, GitHub's machines that we start, and marks nobody has told us about, because we cannot know who left them. If somebody listed has ties to us, the row says so.

So far: 4.

| Date | Who | Device | Piece | Result | Mark | Report |
|---|---|---|---|---|---|---|
| 2026-12-27 | an acquaintance who is a sales partner of ours, no name shown | iPhone | [1,086](https://pieces.yoriai-ai.com/#1086) | the same bits | 8771 | screenshots sent to us; by then the page had counted 3,857 pieces done on that phone |
| 2026-12-27 | somebody outside our companies, no name shown | Windows, Chrome 159; the owner had an AI assistant do it | [10,330](https://pieces.yoriai-ai.com/#10330) | the same bits | 8772 | the line from the page, in a direct message to us |
| 2026-12-28 | Valentyn Rukhaylo, Altru.dev; we know each other from GitHub discussions, no connection to our company | own phone, Android, Chrome 147 | [7,993](https://pieces.yoriai-ai.com/#7993) | the same bits | 8773 | the line from the page, in a direct message to us |
| 2026-12-30 | somebody outside our companies, no name shown | own phone, Android, Samsung Internet 31 | [10,744](https://pieces.yoriai-ai.com/#10744) | the same bits | 8778 | the line from the page, in a direct message to us |
