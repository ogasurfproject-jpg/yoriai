# The enclave fetch runs, series 2 and series 3: plan (draft)

Status (2026-12-20): a draft. Nothing in it has run. It is complete on its own: a reader does not need RUN_PLAN_1.md
to follow it, and where it repeats that plan it says so. Each series' plans are put in the measurement log and cosigned
there, and then the series' two question bundles and this document are anchored in Bitcoin, before its selection block
(section 2). The version anchored with a series is the one in force for that series; any change after that is a new
plan with a new anchor.

What the runs are to show: for one measurement, that YORIAI chose neither the questions asked nor the answers reported,
and that every call of the run is in the record (ENCLAVE_FETCH.md, whole-run proof). It is not a test of the models.

## 0. Why two series

Series 1 (run config `c77816500ccf4473`, plans at log entries 14 and 15, selection block 980799) is closed but not
complete: the real run of one provider (OpenAI, its start at log entry 22) has no end in the log, because the enclave
could not read the newest block from one of its two explorers when the end was sent, and image v4 cannot send an end
again on the same boot. The run of that plan and provider on a later boot ended with no call, which closed the series.
What the first run was answered cannot be shown, so no later run of that plan and provider counts, and the series
cannot become complete.

The rule (check plan_logged, earlier series, in `js/enclave_fetch.js`): plans count only when every earlier series of
the log was closed before them and the newest earlier series is complete. A series that is closed and not complete is
followed by one complete series that does not count; the series after that counts again. This keeps an operator from
closing a series it dislikes and drawing again.

- **Series 2** is that series in between. It is run whole, by the same rules as any series, so that it is complete;
  its own runs do not count (their bundles fail plan_logged for this reason, by design), and they are published as
  they are.
- **Series 3** is the series that counts: every earlier series is closed, and the newest (series 2) is complete.

Each series has its own run config, because a run config fixes its bundles, and a bundle fixes its selection block:
a new block needs a new bundle, so a new run config and a new note in the plans. A plan of an earlier run config cannot
be used again: series 1's plans are closed and one of their runs has no end.

## 1. The question bundle

The published bundle grounding 60 (`datasets/grounding-60-en/questions.json`), as in series 1: the run shows its own
integrity, not the models' quality, and the comparison with the earlier calls checks the new path against the old one.
The bundle is the file in the format `yoriai-question-bundle-v1` made from `questions.json` (the item ids and texts
exactly as there), with `selection` filled in as below; its `bundle_sha256` goes in the plan. The trial bundle holds
one question (the same trial question as series 1), with the same `H`.

## 2. The selection block and the order

- `method`: `yoriai-enclave-select-v1`; `k`: 20 of the 60 items (the trial: 1 of 1).
- The order, for each series:
  1. When the bundles are final, `H` is written into both: the newest height at that time plus 36 (about six hours).
     The run config is written (section 3); its SHA-256 goes into the note of both plans,
     `yoriai-run-plan-v1 sha256:<hex>`. Each model is sent the trial question once with the config's bodies, outside the
     enclave, so that a field a model refuses is found before the plans are logged.
  2. The two plans are signed with the plan key and put in the log, with the earlier series of the log checked first:
     every plan and run start of the log has to be known, every earlier series closed, and the newest complete. For
     series 2 the one exception is named in its settings (`restore_after`: series 1, closed and not complete), and the
     plans say nothing else; for series 3 there is no exception.
  3. The operator's script waits until a checkpoint holding both plans is cosigned by the pinned witnesses, and keeps
     it (the log keeps only its newest 30).
  4. Only then are the two bundles and this document stamped with OpenTimestamps, and the proofs waited for. The
     stamp's block `A` has to be below `H`.
  5. Nothing more until block `H` is mined. The run script checks first, before any VM exists, that the kept
     checkpoint's cosignature is at least two hours and ten minutes older than the time in block `H`'s header (check
     **plan_logged**: Bitcoin lets a block's time run two hours ahead of the time it was mined, and ten minutes are left
     for the witness's clock), and stops otherwise.
- Series 3's plans are logged only after every run of series 2 has ended in the log and series 2 is complete. Its `H`
  is drawn then, not before.
- A plan cosigned in time cannot be withdrawn; its series is closed by running it. A plan logged in time whose
  checkpoint was cosigned late, or whose stamp's block `A` is not below `H`, cannot count; it is still run to the end
  with every answer and closed. A provider that dropped out (calls never sent, or failed without an answer) runs the same
  plan again on a new boot until it has every answer; an answer with an HTTP status other than 200 counts as given and
  is not replaced, and a trial's answers are not counted. A run lost with its VM (no end) is run again on a new boot to
  the end: that closes the series, but its answers cannot all be shown, so one complete series has to come before the
  next one counts (as with series 1).
- What a miner can do: the block hash at `H` is chosen by whoever mines it. A miner who wanted other questions could
  throw away blocks it found and keep mining, at the cost of the reward of each block thrown away (3.125 bitcoin plus
  fees in December 2026). Each discarded block gives one more draw of 20 out of 60; nothing else is in reach. The report
  states this limit, and states the miner of block `H` as the block shows it.

## 3. The judges and the run config

| Judge | Provider | Path | Key |
|---|---|---|---|
| A1 claude-sonnet-5-5, A2 claude-opus-5-5 | Anthropic | enclave fetch | YORIAI's operator's Anthropic key, sealed to the boot |
| A3 gpt-5.5, A4 gpt-5.4-mini | OpenAI | enclave fetch | the operator's OpenAI key, sealed |
| A5 gemini-3.1-pro-preview, A6 gemini-3.8-flash | Google | enclave fetch (Google's OpenAI-compatible path) | the operator's Google AI key, sealed |
| A7 grok-4.7, A8 grok-4.6 | xAI | enclave fetch | the operator's xAI key, sealed |

The image is the fourth image of the enclave fetch program,
`ghcr.io/ogasurfproject-jpg/yoriai-enclave-fetch@sha256:7074777adbf88d81b28e741b877cf0268fef1f008747bf1dc7e5888247dd3f22`
(commit `76864c5`), the one listed in `enclave/programs.json` and used for series 1; no judge is asked some other way
and mixed in. The trial model of each provider is the second of the table for OpenAI (gpt-5.4-mini) and the one of
series 1 for the others (claude-opus-5-5, gemini-3.8-flash, grok-4.6).

Every judge is asked every selected item once, with the instructions and labels of grounding 60 and the fixed fields
the council used (no temperature set; the output limits and JSON reply types of each provider: Anthropic `max_tokens`
12000; OpenAI `max_completion_tokens` 25000 and a JSON object reply; Google `max_tokens` 16384; xAI `max_tokens` 8000
and a JSON object reply). The run config (`yoriai-run-config-v1`, ENCLAVE_FETCH.md section 6) fixes all of this before
the block: the four providers, the models of each (and the one of each trial), the system text and each item's user
text, the fixed fields of each body, and the two bundles with their selection. Its SHA-256 is in both plans' note. The
checker holds every call to it (check **run_config**) and asks every provider to start both plans (check **series**).

Before each provider's real run, one trial run asks the one trial question with one model of that provider. The real
run asks its questions only when the trial run's bundle holds; when it does not, the real run is still started, opened
and ended with no call, so the log shows that provider as started and incomplete rather than left out.

## 4. Redo rules

- The first run of a plan and a provider that ends complete is the one that counts. No later run of that plan and
  provider counts (check **series**).
- A run that ends incomplete may be followed by a new run of the same plan and provider, with the same selection. The
  earlier run's records are published with the later run's bundle, and its answers come first: for each item and judge,
  the first answer in the log is the one counted.
- A run that stops without an end (the machine stops, or the operator stops it) stays in the log as a start without an
  end, and in the report. What it was answered cannot be shown, so no later run of that plan and provider counts.
- Inside a run, a call that failed may be asked again; it is recorded with the next call number, and the report shows
  both. The first answer that came is the one counted, whatever its HTTP status.
- No run is discarded for its results.
- A series is complete when the answer that counts of every judge to every item of the real plan is HTTP 200.
- No call is made before a checkpoint cosigned by a pinned witness includes the run's start (LOG.md section 11).

## 5. Keeping the end (new for series 2 and 3)

Image v4 reads the newest block from both explorers (mempool.space and blockstream.info) before every start, open,
call and end of a run. When an explorer fails for a moment, the enclave refuses the request and records nothing, so a
start, an open or a call can be sent again. The end cannot: image v4 drops the run's key before it reads the block for
the end, so a refused end is refused again on that boot. That is how series 1 lost an end.

The operator's driver therefore keeps the end first, from the VM's own end (the VM is deleted by Google at its
`--max-run-duration`, twelve hours after it is made):

- a refused start, open or call is sent again every 30 seconds, for as long as the times below allow, not for a fixed
  number of tries;
- the end is sent only when both explorers have given the same newest block three times in a row, 5 seconds apart; it
  waits for that until 20 minutes before the VM's end, and then is sent in any case (it is the last chance on that
  boot);
- calls stop 30 minutes before the VM's end; the calls not made leave the run incomplete, and a redo fills them;
- no run is started unless 1 hour 40 minutes are left before the VM's end (an hour for the cosigned start, its calls,
  and the end's 20 minutes): a run that is never started is run on a new boot instead, while a run started that cannot
  end could never count; a provider's trial is started only when its real run can still be started after it (twice
  that time).

What this cannot rule out: an explorer that fails at the very moment of the end, or for longer than the VM lives, still
leaves the run without an end on image v4. The run is then reported as lost, as in section 4. An image that can send
the end again is a later change, with its own listing in `enclave/programs.json`.

## 6. The end record

- Each run ends with its `run_end` record put in the log and cosigned (LOG.md sections 11 and 12).
- The bundles (every record of each boot, the attestations, the question bundle, the end proofs) are published with
  the report, and checked with `python/yoriai_enclave_fetch.py` and `js/enclave_fetch.js`.
- The report lists: the plan and its anchor; the run config; block `H` and the items it selects; every run of every
  provider under both plans, with its start and end entries and its checker's verdict; for series 3, for each judge,
  the first answers and the comparison with the earlier calls of grounding 60; what was left out and why. For series 2
  it says that the series does not count, and why.
- What the checks cannot rule out, stated with the results: YORIAI holds the providers' API keys, so it could ask a
  model the same thing outside the enclave before the run and then make a provider's run fail, or make single calls
  fail. Such a run or call shows as incomplete, unended or failed in the log and in the report: an answer can be made
  missing, not changed or chosen among several.

## 7. Time and cost

- One series on its VM: up to 25 minutes for the boot, then eight runs (a trial and a real run for each provider), each
  waiting for the next hourly cosignature of its start (at most an hour; in series 1, 40 to 60 minutes) and then a few
  minutes of calls. About 8 to 9.5 hours in all, within the VM's twelve. When time runs short the driver starts no new
  run, and the providers left run on a new boot (a redo).
- One Confidential VM (c3-standard-4, Intel TDX, about 0.29 USD an hour) for the hours of the run, deleted at the end,
  and the providers' calls: 20 items, 8 judges, one round, and 4 trial calls. In series 1 the calls of the six judges
  that answered whole cost about 0.28 USD at the providers' list prices; the most a series can cost, every answer at its
  output limit, is about 33 USD for the calls and 3.5 USD for the VM. The operator's run script states the expected cost
  first and asks before it starts.
