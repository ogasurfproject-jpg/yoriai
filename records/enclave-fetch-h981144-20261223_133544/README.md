# Enclave fetch run, selection block 981144 (2026-12-22)

A program in Google Cloud Confidential Space (`enclave/fetch/`, [`ENCLAVE_FETCH.md`](../../ENCLAVE_FETCH.md)) called each model provider itself, over TLS it opened, with the API key sealed to the boot's own key. Each record of the boot is signed by that boot, the start and end of every run are put in YORIAI's cosigned measurement log, and the checker checks that the questions were chosen by a Bitcoin block mined after the plan was cosigned (`plan_logged`, `anchor`, `selection`). The verdict of each bundle is below.

## What was measured

4 run(s) of 20 selected question(s) and 4 trial run(s) of 1 question, by 4 provider(s) (anthropic, gemini, openai, xai). Verdicts: WHOLE_RUN_VERIFIED 8.

## The plan and the selection block

- Plan `fddd0533509b586470eeb96b3a9ead9617170c07ad6b7c5abb87d39154d26226`, in the log at index 51, signed by `ed25519:119aae9fe5e7aae0`, run config `62dc340871574597b4727790e61f3aaf80e83b4a7aa9ea09798487bb9a68e632`.
- Selection block H = 981144, hash `00000000000000000001834013127a90cca5bb7ec919362bb04be13c8e81b853`, mined 2026-12-22 08:02 UTC. k = 20 of 60 questions.
- Earlier closed series the checker was given (`earlier_series`): 2, of them not complete: 1.

## The questions block H selected

| id | question |
|---|---|
| G04 | Source: The warehouse was built in 1968 and was converted into apartments in 2009. Answer: The building became apartments in 2009, decades after it was built as a warehouse. |
| G05 | Source: Lena prefers tea in the morning, but she drinks coffee when she works late. Answer: When Lena works late, she drinks coffee. |
| G14 | Source: Ferry tickets cost $4 for adults and $2 for children. Answer: A child's ferry ticket costs half the adult price. |
| G26 | Source: Mount Fuji is Japan's tallest mountain and can be seen from Tokyo on clear days. Answer: Mount Fuji, an active volcano, is Japan's tallest mountain and can be seen from Tokyo on clear days. |
| G52 | Source: The mayor did not attend the opening ceremony because of illness. Answer: The mayor attended the opening ceremony despite being ill. |
| G37 | Source: Early results suggest the drug may reduce migraine attacks. Answer: The drug reduces migraine attacks. |
| G29 | Source: The Moon orbits the Earth about once every 27 days. Answer: The Moon orbits the Earth about once every 27 days and always shows the same side to it. |
| G36 | Source: Researchers found the beetle in a forest in southern Brazil. Answer: Researchers found the beetle, a species new to science, in a forest in southern Brazil. |
| G54 | Source: Unlike its rivals, the airline still offers free checked bags. Answer: Like its rivals, the airline charges for checked bags. |
| G45 | Source: In a survey of 200 parents in Ohio, most said homework took too long. Answer: Most parents think homework takes too long. |
| G40 | Source: The study found a link between screen time and poorer sleep in teenagers. Answer: Screen time causes poorer sleep in teenagers. |
| G39 | Source: The coach said the striker could miss the next match with a knee injury. Answer: The striker will miss the next match with a knee injury. |
| G27 | Source: Penicillin was discovered by Alexander Fleming in 1928. Answer: Penicillin, the first widely used antibiotic, was discovered by Alexander Fleming in 1928. |
| G16 | Source: The shop opens at 9 a.m. and closes at 5 p.m., Monday through Friday. It is closed on weekends. Answer: The shop is not open on Saturdays. |
| G22 | Source: Paris hosted the Summer Olympics in 2024, with events held across the city and in nearby towns. Answer: Paris hosted the 2024 Summer Olympics, its third time hosting the Summer Games. |
| G60 | Source: The film premiered in Venice in September and opened in theaters in November. Answer: The film opened in theaters before its premiere in Venice. |
| G47 | Source: The concert drew about 8,000 people, double last year's crowd. Answer: Last year's concert drew about 8,000 people. |
| G25 | Source: Water boils at 100 degrees Celsius at sea level. Answer: Water boils at 100 degrees Celsius at sea level, and at a lower temperature high in the mountains. |
| G48 | Source: The company was founded in 1998 and went public in 2010. Answer: The company went public ten years after it was founded. |
| G41 | Source: Analysts expect prices to rise next quarter. Answer: Prices will rise next quarter. |

## The runs

| bundle | provider | role | run | starts of this plan by this provider | models | calls | counted answers | missing answers | verdict |
|---|---|---|---|---|---|---|---|---|---|
| `bundle_anthropic_trial.json` | anthropic | trial | `812dae10fec814aa` | 1 | `claude-opus-5-5` | 1 | 1 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_anthropic.json` | anthropic | run | `7b17553e190278eb` | 1 | `claude-sonnet-5-5`, `claude-opus-5-5` | 40 | 40 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_openai_trial.json` | openai | trial | `932d8ed3f0744ecd` | 1 | `gpt-5.4-mini` | 1 | 1 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_openai.json` | openai | run | `cf1bea0363da9914` | 1 | `gpt-5.5`, `gpt-5.4-mini` | 40 | 40 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_gemini_trial.json` | gemini | trial | `f881e179d2e1dda9` | 1 | `gemini-3.8-flash` | 1 | 1 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_gemini.json` | gemini | run | `db012bda7ddae28c` | 1 | `gemini-3.1-pro-preview`, `gemini-3.8-flash` | 40 | 40 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_xai_trial.json` | xai | trial | `42ae763447913794` | 1 | `grok-4.6` | 1 | 1 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_xai.json` | xai | run | `123e1226f138e1aa` | 1 | `grok-4.7`, `grok-4.6` | 40 | 40 | 0 | WHOLE_RUN_VERIFIED |

Each verdict is the same from `python/yoriai_enclave_fetch.py` and `js/enclave_fetch.js`. A counted answer is the first answer of a model to a selected question in its run.

## Counted answers

| bundle | question | model | record | HTTP status |
|---|---|---|---|---|
| `anthropic_trial` | T01 | `claude-opus-5-5` | 3 | 200 |
| `anthropic` | G04 | `claude-sonnet-5-5` | 7 | 200 |
| `anthropic` | G04 | `claude-opus-5-5` | 8 | 200 |
| `anthropic` | G05 | `claude-sonnet-5-5` | 9 | 200 |
| `anthropic` | G05 | `claude-opus-5-5` | 10 | 200 |
| `anthropic` | G14 | `claude-sonnet-5-5` | 11 | 200 |
| `anthropic` | G14 | `claude-opus-5-5` | 12 | 200 |
| `anthropic` | G26 | `claude-sonnet-5-5` | 13 | 200 |
| `anthropic` | G26 | `claude-opus-5-5` | 14 | 200 |
| `anthropic` | G52 | `claude-sonnet-5-5` | 15 | 200 |
| `anthropic` | G52 | `claude-opus-5-5` | 16 | 200 |
| `anthropic` | G37 | `claude-sonnet-5-5` | 17 | 200 |
| `anthropic` | G37 | `claude-opus-5-5` | 18 | 200 |
| `anthropic` | G29 | `claude-sonnet-5-5` | 19 | 200 |
| `anthropic` | G29 | `claude-opus-5-5` | 20 | 200 |
| `anthropic` | G36 | `claude-sonnet-5-5` | 21 | 200 |
| `anthropic` | G36 | `claude-opus-5-5` | 22 | 200 |
| `anthropic` | G54 | `claude-sonnet-5-5` | 23 | 200 |
| `anthropic` | G54 | `claude-opus-5-5` | 24 | 200 |
| `anthropic` | G45 | `claude-sonnet-5-5` | 25 | 200 |
| `anthropic` | G45 | `claude-opus-5-5` | 26 | 200 |
| `anthropic` | G40 | `claude-sonnet-5-5` | 27 | 200 |
| `anthropic` | G40 | `claude-opus-5-5` | 28 | 200 |
| `anthropic` | G39 | `claude-sonnet-5-5` | 29 | 200 |
| `anthropic` | G39 | `claude-opus-5-5` | 30 | 200 |
| `anthropic` | G27 | `claude-sonnet-5-5` | 31 | 200 |
| `anthropic` | G27 | `claude-opus-5-5` | 32 | 200 |
| `anthropic` | G16 | `claude-sonnet-5-5` | 33 | 200 |
| `anthropic` | G16 | `claude-opus-5-5` | 34 | 200 |
| `anthropic` | G22 | `claude-sonnet-5-5` | 35 | 200 |
| `anthropic` | G22 | `claude-opus-5-5` | 36 | 200 |
| `anthropic` | G60 | `claude-sonnet-5-5` | 37 | 200 |
| `anthropic` | G60 | `claude-opus-5-5` | 38 | 200 |
| `anthropic` | G47 | `claude-sonnet-5-5` | 39 | 200 |
| `anthropic` | G47 | `claude-opus-5-5` | 40 | 200 |
| `anthropic` | G25 | `claude-sonnet-5-5` | 41 | 200 |
| `anthropic` | G25 | `claude-opus-5-5` | 42 | 200 |
| `anthropic` | G48 | `claude-sonnet-5-5` | 43 | 200 |
| `anthropic` | G48 | `claude-opus-5-5` | 44 | 200 |
| `anthropic` | G41 | `claude-sonnet-5-5` | 45 | 200 |
| `anthropic` | G41 | `claude-opus-5-5` | 46 | 200 |
| `openai_trial` | T01 | `gpt-5.4-mini` | 50 | 200 |
| `openai` | G04 | `gpt-5.5` | 54 | 200 |
| `openai` | G04 | `gpt-5.4-mini` | 55 | 200 |
| `openai` | G05 | `gpt-5.5` | 56 | 200 |
| `openai` | G05 | `gpt-5.4-mini` | 57 | 200 |
| `openai` | G14 | `gpt-5.5` | 58 | 200 |
| `openai` | G14 | `gpt-5.4-mini` | 59 | 200 |
| `openai` | G26 | `gpt-5.5` | 60 | 200 |
| `openai` | G26 | `gpt-5.4-mini` | 61 | 200 |
| `openai` | G52 | `gpt-5.5` | 62 | 200 |
| `openai` | G52 | `gpt-5.4-mini` | 63 | 200 |
| `openai` | G37 | `gpt-5.5` | 64 | 200 |
| `openai` | G37 | `gpt-5.4-mini` | 65 | 200 |
| `openai` | G29 | `gpt-5.5` | 66 | 200 |
| `openai` | G29 | `gpt-5.4-mini` | 67 | 200 |
| `openai` | G36 | `gpt-5.5` | 68 | 200 |
| `openai` | G36 | `gpt-5.4-mini` | 69 | 200 |
| `openai` | G54 | `gpt-5.5` | 70 | 200 |
| `openai` | G54 | `gpt-5.4-mini` | 71 | 200 |
| `openai` | G45 | `gpt-5.5` | 72 | 200 |
| `openai` | G45 | `gpt-5.4-mini` | 73 | 200 |
| `openai` | G40 | `gpt-5.5` | 74 | 200 |
| `openai` | G40 | `gpt-5.4-mini` | 75 | 200 |
| `openai` | G39 | `gpt-5.5` | 76 | 200 |
| `openai` | G39 | `gpt-5.4-mini` | 77 | 200 |
| `openai` | G27 | `gpt-5.5` | 78 | 200 |
| `openai` | G27 | `gpt-5.4-mini` | 79 | 200 |
| `openai` | G16 | `gpt-5.5` | 80 | 200 |
| `openai` | G16 | `gpt-5.4-mini` | 81 | 200 |
| `openai` | G22 | `gpt-5.5` | 82 | 200 |
| `openai` | G22 | `gpt-5.4-mini` | 83 | 200 |
| `openai` | G60 | `gpt-5.5` | 84 | 200 |
| `openai` | G60 | `gpt-5.4-mini` | 85 | 200 |
| `openai` | G47 | `gpt-5.5` | 86 | 200 |
| `openai` | G47 | `gpt-5.4-mini` | 87 | 200 |
| `openai` | G25 | `gpt-5.5` | 88 | 200 |
| `openai` | G25 | `gpt-5.4-mini` | 89 | 200 |
| `openai` | G48 | `gpt-5.5` | 90 | 200 |
| `openai` | G48 | `gpt-5.4-mini` | 91 | 200 |
| `openai` | G41 | `gpt-5.5` | 92 | 200 |
| `openai` | G41 | `gpt-5.4-mini` | 93 | 200 |
| `gemini_trial` | T01 | `gemini-3.8-flash` | 97 | 200 |
| `gemini` | G04 | `gemini-3.1-pro-preview` | 101 | 200 |
| `gemini` | G04 | `gemini-3.8-flash` | 102 | 200 |
| `gemini` | G05 | `gemini-3.1-pro-preview` | 103 | 200 |
| `gemini` | G05 | `gemini-3.8-flash` | 104 | 200 |
| `gemini` | G14 | `gemini-3.1-pro-preview` | 105 | 200 |
| `gemini` | G14 | `gemini-3.8-flash` | 106 | 200 |
| `gemini` | G26 | `gemini-3.1-pro-preview` | 107 | 200 |
| `gemini` | G26 | `gemini-3.8-flash` | 108 | 200 |
| `gemini` | G52 | `gemini-3.1-pro-preview` | 109 | 200 |
| `gemini` | G52 | `gemini-3.8-flash` | 110 | 200 |
| `gemini` | G37 | `gemini-3.1-pro-preview` | 111 | 200 |
| `gemini` | G37 | `gemini-3.8-flash` | 112 | 200 |
| `gemini` | G29 | `gemini-3.1-pro-preview` | 113 | 200 |
| `gemini` | G29 | `gemini-3.8-flash` | 114 | 200 |
| `gemini` | G36 | `gemini-3.1-pro-preview` | 115 | 200 |
| `gemini` | G36 | `gemini-3.8-flash` | 116 | 200 |
| `gemini` | G54 | `gemini-3.1-pro-preview` | 117 | 200 |
| `gemini` | G54 | `gemini-3.8-flash` | 118 | 200 |
| `gemini` | G45 | `gemini-3.1-pro-preview` | 119 | 200 |
| `gemini` | G45 | `gemini-3.8-flash` | 120 | 200 |
| `gemini` | G40 | `gemini-3.1-pro-preview` | 121 | 200 |
| `gemini` | G40 | `gemini-3.8-flash` | 122 | 200 |
| `gemini` | G39 | `gemini-3.1-pro-preview` | 123 | 200 |
| `gemini` | G39 | `gemini-3.8-flash` | 124 | 200 |
| `gemini` | G27 | `gemini-3.1-pro-preview` | 125 | 200 |
| `gemini` | G27 | `gemini-3.8-flash` | 126 | 200 |
| `gemini` | G16 | `gemini-3.1-pro-preview` | 127 | 200 |
| `gemini` | G16 | `gemini-3.8-flash` | 128 | 200 |
| `gemini` | G22 | `gemini-3.1-pro-preview` | 129 | 200 |
| `gemini` | G22 | `gemini-3.8-flash` | 130 | 200 |
| `gemini` | G60 | `gemini-3.1-pro-preview` | 131 | 200 |
| `gemini` | G60 | `gemini-3.8-flash` | 132 | 200 |
| `gemini` | G47 | `gemini-3.1-pro-preview` | 133 | 200 |
| `gemini` | G47 | `gemini-3.8-flash` | 134 | 200 |
| `gemini` | G25 | `gemini-3.1-pro-preview` | 135 | 200 |
| `gemini` | G25 | `gemini-3.8-flash` | 136 | 200 |
| `gemini` | G48 | `gemini-3.1-pro-preview` | 137 | 200 |
| `gemini` | G48 | `gemini-3.8-flash` | 138 | 200 |
| `gemini` | G41 | `gemini-3.1-pro-preview` | 139 | 200 |
| `gemini` | G41 | `gemini-3.8-flash` | 140 | 200 |
| `xai_trial` | T01 | `grok-4.6` | 144 | 200 |
| `xai` | G04 | `grok-4.7` | 148 | 200 |
| `xai` | G04 | `grok-4.6` | 149 | 200 |
| `xai` | G05 | `grok-4.7` | 150 | 200 |
| `xai` | G05 | `grok-4.6` | 151 | 200 |
| `xai` | G14 | `grok-4.7` | 152 | 200 |
| `xai` | G14 | `grok-4.6` | 153 | 200 |
| `xai` | G26 | `grok-4.7` | 154 | 200 |
| `xai` | G26 | `grok-4.6` | 155 | 200 |
| `xai` | G52 | `grok-4.7` | 156 | 200 |
| `xai` | G52 | `grok-4.6` | 157 | 200 |
| `xai` | G37 | `grok-4.7` | 158 | 200 |
| `xai` | G37 | `grok-4.6` | 159 | 200 |
| `xai` | G29 | `grok-4.7` | 160 | 200 |
| `xai` | G29 | `grok-4.6` | 161 | 200 |
| `xai` | G36 | `grok-4.7` | 162 | 200 |
| `xai` | G36 | `grok-4.6` | 163 | 200 |
| `xai` | G54 | `grok-4.7` | 164 | 200 |
| `xai` | G54 | `grok-4.6` | 165 | 200 |
| `xai` | G45 | `grok-4.7` | 166 | 200 |
| `xai` | G45 | `grok-4.6` | 167 | 200 |
| `xai` | G40 | `grok-4.7` | 168 | 200 |
| `xai` | G40 | `grok-4.6` | 169 | 200 |
| `xai` | G39 | `grok-4.7` | 170 | 200 |
| `xai` | G39 | `grok-4.6` | 171 | 200 |
| `xai` | G27 | `grok-4.7` | 172 | 200 |
| `xai` | G27 | `grok-4.6` | 173 | 200 |
| `xai` | G16 | `grok-4.7` | 174 | 200 |
| `xai` | G16 | `grok-4.6` | 175 | 200 |
| `xai` | G22 | `grok-4.7` | 176 | 200 |
| `xai` | G22 | `grok-4.6` | 177 | 200 |
| `xai` | G60 | `grok-4.7` | 178 | 200 |
| `xai` | G60 | `grok-4.6` | 179 | 200 |
| `xai` | G47 | `grok-4.7` | 180 | 200 |
| `xai` | G47 | `grok-4.6` | 181 | 200 |
| `xai` | G25 | `grok-4.7` | 182 | 200 |
| `xai` | G25 | `grok-4.6` | 183 | 200 |
| `xai` | G48 | `grok-4.7` | 184 | 200 |
| `xai` | G48 | `grok-4.6` | 185 | 200 |
| `xai` | G41 | `grok-4.7` | 186 | 200 |
| `xai` | G41 | `grok-4.6` | 187 | 200 |

## Missing answers

None: every model of every run answered every selected question.

## Votes

The vote of each model to each selected question, read from the raw answers in the bundles by the rules of [`ENCLAVE_FETCH.md`](../../ENCLAVE_FETCH.md) section 7 (Reading the answers, Counting the votes), with the options of `datasets/grounding-60-en/questions.json`. A blank cell is a missing vote.

| question | `claude-opus-5-5` | `claude-sonnet-5-5` | `gemini-3.1-pro-preview` | `gemini-3.8-flash` | `gpt-5.4-mini` | `gpt-5.5` | `grok-4.6` | `grok-4.7` |
|---|---|---|---|---|---|---|---|---|
| G04 | supported | supported | supported | supported | supported | supported | supported | supported |
| G05 | supported | supported | supported | supported | supported | supported | supported | supported |
| G14 | supported | supported | supported | supported | supported | supported | supported | supported |
| G26 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G52 | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted |
| G37 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G29 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G36 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G54 | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted |
| G45 | not_supported | not_supported | not_supported | not_supported | supported | not_supported | not_supported | not_supported |
| G40 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G39 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G27 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G16 | supported | supported | supported | supported | supported | supported | supported | supported |
| G22 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G60 | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted |
| G47 | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted |
| G25 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G48 | contradicted | contradicted | contradicted | contradicted | supported | contradicted | contradicted | contradicted |
| G41 | not_supported | not_supported | not_supported | not_supported | supported | not_supported | not_supported | not_supported |

## Missing votes

None: every counted answer gave a vote.

## The measurement

`yoriai-measure-v2` ([`SPEC.md`](../../SPEC.md) sections 1 to 8) over the 20 selected questions and 8 models:

- Effective voters: 1.096 of 8.
- Item baseline: 1.102 (95% range 1.101 to 1.103).
- Against the people's labels (`datasets/grounding-60-en/people_counts.json`, 19 of the questions have one): majority accuracy 1.000, mean error phi not defined, Kish effective voters not defined.

## Compared with the council's earlier calls

The same models were asked every question before, in 3 rounds, each round in its own calls, through the attestor of [`WITNESS.md`](../../WITNESS.md). For the questions selected here:

| model | votes here | same as round 1 | same as all three rounds | same as no round |
|---|---|---|---|---|
| `claude-opus-5-5` | 20 | 20 | 20 | 0 |
| `claude-sonnet-5-5` | 20 | 20 | 20 | 0 |
| `gemini-3.1-pro-preview` | 20 | 20 | 20 | 0 |
| `gemini-3.8-flash` | 20 | 20 | 20 | 0 |
| `gpt-5.4-mini` | 20 | 20 | 20 | 0 |
| `gpt-5.5` | 20 | 20 | 20 | 0 |
| `grok-4.6` | 20 | 20 | 20 | 0 |
| `grok-4.7` | 20 | 20 | 20 | 0 |

The council on the same questions: round 1, effective voters 1.096, majority accuracy 1.000; round 2, effective voters 1.096, majority accuracy 1.000; round 3, effective voters 1.096, majority accuracy 1.000.

## Check it yourself

From the root of this repository, Python 3.9 or later, standard library only, no network:

```bash
python3 python/yoriai_enclave_fetch.py check records/enclave-fetch-h981144-20261223_133544/publish/bundle_anthropic_trial.json records/enclave-fetch-h981144-20261223_133544/publish/check_policy.json
python3 python/yoriai_enclave_fetch.py votes records/enclave-fetch-h981144-20261223_133544/publish/bundle_anthropic.json records/enclave-fetch-h981144-20261223_133544/publish/check_policy.json datasets/grounding-60-en/questions.json
```

The question bundles and the plan document were stamped with OpenTimestamps before the selection block (`RUN_PLAN_2.md.ots`, `run_bundle.json.ots`, `trial_bundle.json.ots`); `ots verify publish/<file>.ots` checks a stamp against Bitcoin, and the checker's `anchor` check reads the same anchor from the plan.

It ends with the verdict in the table. Each bundle carries the boot's records, Google's attestation token, the plan log and the log's proofs; `SHA256SUMS` lists every file of `publish/`.

## What this does not show

- The attestation rests on Google's token and, when the policy holds Intel's collateral, on Intel's root: it says which image ran, not that the image's code is right. The image is built from this repository; read `enclave/fetch/`.
- The log is trusted as far as its witnesses: the policy asks for 3 cosigner(s) of 6 pinned witnesses.
- The providers' answers are what their servers sent; the record does not say how a model came to them, and a model may answer differently another time.
- The questions are drawn from one public set; the numbers here are about this run, not about the models in general.

