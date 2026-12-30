# One number, followed down to the bits

A number about AI judges usually has to be believed. This one can be followed: from the number, through the votes it is made of and the
signed answers those votes were read from, down to single steps of the calculations the answers came out of. One command does it,
on any computer with Node.js 20 or later:

```
npx yoriai chain        # about 60 MB to fetch, no model, nothing is sent
npx yoriai chain 50     # the same with 50 pieces instead of 3
```

The number is 2.067: four small open-weights judges (Gemma 4 E2B, Granite 4.2 3B, Ministral 3 3B, Qwen3 4B) on the 60 questions of
[following 60](../../datasets/following-60-en/) hold about two independent votes, not four.

## The links

Each one starts from what the one before it ends in.

| | What is done on your computer | What it ends in |
|---|---|---|
| 1 the number | computed from the 240 votes in `request.json` | the votes |
| 2 the log | the receipt of entry 69 of the public log is checked: its signature, its place in the log, and that these votes and this number are what the entry committed to | the signed head of the log |
| 3 Bitcoin | the head is followed to a block, as two block explorers show it; the entry names an earlier block, so it was made between the two | the time |
| 4 the votes | the four signed records of [`attested-judge-3`](../attested-judge-3/) are fetched and checked, and all 240 votes are read again from the answers in them | the answers, each signed inside a locked machine that names the model's file |
| 5 whose word | Google signed which program ran in those four machines. The answers are compared with those the same four judges gave in machines that Intel vouches for ([`attested-judge-4`](../attested-judge-4/), [`attested-judge-5`](../attested-judge-5/)), and in Microsoft's cloud on AMD's processors, which sign the report themselves ([`attested-judge-6`](../attested-judge-6/)) | the same bits, whichever of the three you believe |
| 6 the bits | Every one of the 240 answers is cut into pieces, 3,519,349 in all ([`pieces-2`](../pieces-2/)); some, drawn on your computer from any of the answers, are done again without a model's file | the steps of the calculation |
| 7 other people | the marks that the first three people listed in [`VERIFIED.md`](../../VERIFIED.md#pieces-done-on-other-peoples-devices) left when they did a piece on their own device are done again | work that was not ours |

The last line is `CHAIN_WHOLE`, or `CHAIN_BROKEN` with the link that does not hold. While Bitcoin has not taken the head yet it is
`CHAIN_WAITS_FOR_BITCOIN`. A server that does not answer is neither: the program stops with `STOP` and can be started again.

In a clone of this repository, without the network, for links 1, 2, 4 and 5, and as far as the proof goes for link 3:

```
node portable/chain.mjs --records
node portable/chain_test.mjs        # copies with one thing changed, each broken at its link
```

`request.json` is what was measured, `answer.json` the answer with the log's receipt, `proof.ots` the finished OpenTimestamps proof of the log's
head, `chain.json` the names of the parts, with the list of all pieces, and the SHA-256 of the files under Intel's word and AMD's. With the proof here, link 3 needs two block explorers and nothing of ours.

## What a whole chain does not show

- **That the judges are right.** The number is about independence. As a council these four are weak: their majority was right on 53% of these questions.
- **Every piece.** You draw some. Each is one of 3,519,349, and a wrong piece shows only to who draws it. Four kinds of machine at GitHub, started by us, did them all ([`pieces-2`](../pieces-2/)).
- **When the votes were cast.** Link 3 is about the entry in the log, made two days after the answers. The signed records name the Bitcoin blocks of their own time.
- **Who the other people are.** Link 7 shows that the work of their pieces was done. That they did it is their word, given to us.
- **The hardware, as such.** Google's and Intel's services read what a processor of Intel's signs, in Google's data centers. The third word is that of AMD's processors in Microsoft's. A flaw in one kind leaves the other; that no maker's lock can be opened is not shown. Links 6 and 7 need no locked machine.
- **Anything about closed models.** Which model answers behind a company's service stays that company's word ([`WITNESS.md`](../../WITNESS.md), section 8).
