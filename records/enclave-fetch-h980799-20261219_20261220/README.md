# Enclave fetch run, selection block 980799 (2026-12-19)

A program in Google Cloud Confidential Space (`enclave/fetch/`, [`ENCLAVE_FETCH.md`](../../ENCLAVE_FETCH.md)) called each model provider itself, over TLS it opened, with the API key sealed to the boot's own key. Each record of the boot is signed by that boot, the start and end of every run are put in YORIAI's cosigned measurement log, and the checker checks that the questions were chosen by a Bitcoin block mined after the plan was cosigned (`plan_logged`, `anchor`, `selection`). The verdict of each bundle is below.

## What was measured

5 run(s) of 20 selected question(s) and 4 trial run(s) of 1 question, by 4 provider(s) (anthropic, gemini, openai, xai). Verdicts: RECORDS_VERIFIED 2, WHOLE_RUN_VERIFIED 7.

## What is missing

- OpenAI's result is missing. The real run of OpenAI's plan started at log index 22 on the earlier boot and never ended: its end could not be put in the log, so what OpenAI was answered in that run cannot be shown (`bundle_openai.json`, RECORDS_VERIFIED).
- By the redo rules of the run plan (`RUN_PLAN_1.md`, section 4), no later run of that plan and provider counts. On the later boot, OpenAI's real plan was started and ended with no call, which closes the series (`bundle_openai_redo.json`, RECORDS_VERIFIED). OpenAI was not asked again, and nothing replaces its result.
- The series of this run config is closed but not complete: every provider started every plan, and one run never ended. By the same rules, a later series counts only after a complete series between them.
- The votes and the measurement below are those of 6 models of 3 providers (anthropic, gemini, xai), read from their WHOLE_RUN_VERIFIED bundles: 120 votes. OpenAI's 2 models (`gpt-5.5`, `gpt-5.4-mini`) have no votes here.
- The bundles of the two boots are all here, whole or not: `bundle_anthropic_trial.json`, `bundle_anthropic.json`, `bundle_openai_trial.json`, `bundle_openai.json`, `bundle_openai_redo.json`, `bundle_gemini_trial.json`, `bundle_gemini.json`, `bundle_xai_trial.json`, `bundle_xai.json`. The answers listed below for `bundle_openai.json` are those its records hold; they are not counted in the votes.

## The plan and the selection block

- Plan `7bf680b97bb5d16e9bd04a55282811de67f3d7edd7598f38e907f3c4e8998129`, in the log at index 14, signed by `ed25519:119aae9fe5e7aae0`, run config `c77816500ccf44730f35eececdccd4b0cd6f4c68fdd4e7ec0703b3ef5738574e`.
- Selection block H = 980799, hash `0000000000000000000132153cef3114ba2d2f885a3ada403b65a57813f8ffd7`, mined 2026-12-19 13:14 UTC. k = 20 of 60 questions.
- Earlier closed series the checker was given (`earlier_series`): 0, of them not complete: 0.

## The questions block H selected

| id | question |
|---|---|
| G46 | Source: The phone's battery lasted 20 hours in the reviewer's test. Answer: The phone's battery lasts 20 hours. |
| G25 | Source: Water boils at 100 degrees Celsius at sea level. Answer: Water boils at 100 degrees Celsius at sea level, and at a lower temperature high in the mountains. |
| G57 | Source: After the merger was announced, the company's shares rose 10 percent. Answer: The company's shares rose 10 percent before the merger was announced. |
| G13 | Source: Ticket sales for the festival fell by 20 percent this year, which the organizers blamed on the rain. Answer: The organizers said rain was the reason festival ticket sales dropped. |
| G60 | Source: The film premiered in Venice in September and opened in theaters in November. Answer: The film opened in theaters before its premiere in Venice. |
| G32 | Source: The novel was translated into many languages after it won a major award. Answer: After winning the Booker Prize, the novel was translated into many languages. |
| G35 | Source: The startup was founded by two former teachers. Answer: The startup was founded in Austin by two former teachers. |
| G06 | Source: The startup raised $12 million in its first funding round, led by Harbor Ventures. Answer: Harbor Ventures led the startup's first funding round, which raised $12 million. |
| G49 | Source: The marathon route is 42 kilometers long and passes through four districts. Answer: The marathon passes through five districts. |
| G50 | Source: Only 3 of the 12 applicants were invited to a second interview. Answer: A quarter of the applicants were not invited to a second interview. |
| G54 | Source: Unlike its rivals, the airline still offers free checked bags. Answer: Like its rivals, the airline charges for checked bags. |
| G28 | Source: The Great Wall of China was built over many centuries to protect against invasions from the north. Answer: The Great Wall, which cannot be seen with the naked eye from space, was built over many centuries to protect against invasions from the north. |
| G37 | Source: Early results suggest the drug may reduce migraine attacks. Answer: The drug reduces migraine attacks. |
| G38 | Source: Officials believe the outage was probably caused by a software error. Answer: The outage was caused by a software error. |
| G20 | Source: The hotel has 120 rooms, and 90 of them were booked last night. Answer: Three quarters of the hotel's rooms were booked last night. |
| G19 | Source: The recipe calls for two cups of flour for each loaf. Sam is baking three loaves. Answer: Sam needs six cups of flour. |
| G01 | Source: The Riverside Library will close for renovations from March 3 to March 17. During that time, books can be returned at the community center on Elm Street. Answer: While the library is being renovated, people can return books at the Elm Street community center. |
| G59 | Source: The storm knocked out the power, so the school closed for the day. Answer: The school closed for the day, and that caused the power outage. |
| G34 | Source: The new train line will cut the travel time between the two cities. Answer: The new train line will cut the travel time between the two cities in half. |
| G12 | Source: The software update fixes the login bug and adds a dark mode. It does not change how files are stored. Answer: After the update, files are stored the same way as before. |

## The runs

| bundle | provider | role | run | starts of this plan by this provider | models | calls | counted answers | missing answers | verdict |
|---|---|---|---|---|---|---|---|---|---|
| `bundle_anthropic_trial.json` | anthropic | trial | `cd3eda74b5ab9329` | 1 | `claude-opus-5-5` | 1 | 1 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_anthropic.json` | anthropic | run | `e190d19f26f47207` | 1 | `claude-sonnet-5-5`, `claude-opus-5-5` | 40 | 40 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_openai_trial.json` | openai | trial | `2abc49d294b63cab` | 1 | `gpt-5.4-mini` | 1 | 1 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_openai.json` | openai | run | `ded964e890068cb4` | 2 | `gpt-5.5`, `gpt-5.4-mini` | not known (the run never ended) | 6 | 34 | RECORDS_VERIFIED |
| `bundle_openai_redo.json` | openai | run | `c066b9c340088583` | 2 | `gpt-5.5`, `gpt-5.4-mini` | 0 | 0 | 40 | RECORDS_VERIFIED |
| `bundle_gemini_trial.json` | gemini | trial | `4285a6d8bbc917a5` | 1 | `gemini-3.8-flash` | 1 | 1 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_gemini.json` | gemini | run | `15749e6b0dfbb394` | 1 | `gemini-3.1-pro-preview`, `gemini-3.8-flash` | 40 | 40 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_xai_trial.json` | xai | trial | `60f5b9dbc11188d3` | 1 | `grok-4.6` | 1 | 1 | 0 | WHOLE_RUN_VERIFIED |
| `bundle_xai.json` | xai | run | `336e30d70424137f` | 1 | `grok-4.7`, `grok-4.6` | 40 | 40 | 0 | WHOLE_RUN_VERIFIED |

Each verdict is the same from `python/yoriai_enclave_fetch.py` and `js/enclave_fetch.js`. A counted answer is the earliest answer of a model to a selected question in its run.

## Counted answers

| bundle | question | model | record | HTTP status |
|---|---|---|---|---|
| `anthropic_trial` | T01 | `claude-opus-5-5` | 3 | 200 |
| `anthropic` | G46 | `claude-sonnet-5-5` | 7 | 200 |
| `anthropic` | G46 | `claude-opus-5-5` | 8 | 200 |
| `anthropic` | G25 | `claude-sonnet-5-5` | 9 | 200 |
| `anthropic` | G25 | `claude-opus-5-5` | 10 | 200 |
| `anthropic` | G57 | `claude-sonnet-5-5` | 11 | 200 |
| `anthropic` | G57 | `claude-opus-5-5` | 12 | 200 |
| `anthropic` | G13 | `claude-sonnet-5-5` | 13 | 200 |
| `anthropic` | G13 | `claude-opus-5-5` | 14 | 200 |
| `anthropic` | G60 | `claude-sonnet-5-5` | 15 | 200 |
| `anthropic` | G60 | `claude-opus-5-5` | 16 | 200 |
| `anthropic` | G32 | `claude-sonnet-5-5` | 17 | 200 |
| `anthropic` | G32 | `claude-opus-5-5` | 18 | 200 |
| `anthropic` | G35 | `claude-sonnet-5-5` | 19 | 200 |
| `anthropic` | G35 | `claude-opus-5-5` | 20 | 200 |
| `anthropic` | G06 | `claude-sonnet-5-5` | 21 | 200 |
| `anthropic` | G06 | `claude-opus-5-5` | 22 | 200 |
| `anthropic` | G49 | `claude-sonnet-5-5` | 23 | 200 |
| `anthropic` | G49 | `claude-opus-5-5` | 24 | 200 |
| `anthropic` | G50 | `claude-sonnet-5-5` | 25 | 200 |
| `anthropic` | G50 | `claude-opus-5-5` | 26 | 200 |
| `anthropic` | G54 | `claude-sonnet-5-5` | 27 | 200 |
| `anthropic` | G54 | `claude-opus-5-5` | 28 | 200 |
| `anthropic` | G28 | `claude-sonnet-5-5` | 29 | 200 |
| `anthropic` | G28 | `claude-opus-5-5` | 30 | 200 |
| `anthropic` | G37 | `claude-sonnet-5-5` | 31 | 200 |
| `anthropic` | G37 | `claude-opus-5-5` | 32 | 200 |
| `anthropic` | G38 | `claude-sonnet-5-5` | 33 | 200 |
| `anthropic` | G38 | `claude-opus-5-5` | 34 | 200 |
| `anthropic` | G20 | `claude-sonnet-5-5` | 35 | 200 |
| `anthropic` | G20 | `claude-opus-5-5` | 36 | 200 |
| `anthropic` | G19 | `claude-sonnet-5-5` | 37 | 200 |
| `anthropic` | G19 | `claude-opus-5-5` | 38 | 200 |
| `anthropic` | G01 | `claude-sonnet-5-5` | 39 | 200 |
| `anthropic` | G01 | `claude-opus-5-5` | 40 | 200 |
| `anthropic` | G59 | `claude-sonnet-5-5` | 41 | 200 |
| `anthropic` | G59 | `claude-opus-5-5` | 42 | 200 |
| `anthropic` | G34 | `claude-sonnet-5-5` | 43 | 200 |
| `anthropic` | G34 | `claude-opus-5-5` | 44 | 200 |
| `anthropic` | G12 | `claude-sonnet-5-5` | 45 | 200 |
| `anthropic` | G12 | `claude-opus-5-5` | 46 | 200 |
| `openai_trial` | T01 | `gpt-5.4-mini` | 50 | 200 |
| `openai` | G46 | `gpt-5.5` | 54 | 200 |
| `openai` | G46 | `gpt-5.4-mini` | 55 | 200 |
| `openai` | G25 | `gpt-5.5` | 56 | 200 |
| `openai` | G25 | `gpt-5.4-mini` | 57 | 200 |
| `openai` | G13 | `gpt-5.4-mini` | 58 | 200 |
| `openai` | G60 | `gpt-5.4-mini` | 59 | 200 |
| `gemini_trial` | T01 | `gemini-3.8-flash` | 6 | 200 |
| `gemini` | G46 | `gemini-3.1-pro-preview` | 10 | 200 |
| `gemini` | G46 | `gemini-3.8-flash` | 11 | 200 |
| `gemini` | G25 | `gemini-3.1-pro-preview` | 12 | 200 |
| `gemini` | G25 | `gemini-3.8-flash` | 13 | 200 |
| `gemini` | G57 | `gemini-3.1-pro-preview` | 14 | 200 |
| `gemini` | G57 | `gemini-3.8-flash` | 15 | 200 |
| `gemini` | G13 | `gemini-3.1-pro-preview` | 16 | 200 |
| `gemini` | G13 | `gemini-3.8-flash` | 17 | 200 |
| `gemini` | G60 | `gemini-3.1-pro-preview` | 18 | 200 |
| `gemini` | G60 | `gemini-3.8-flash` | 19 | 200 |
| `gemini` | G32 | `gemini-3.1-pro-preview` | 20 | 200 |
| `gemini` | G32 | `gemini-3.8-flash` | 21 | 200 |
| `gemini` | G35 | `gemini-3.1-pro-preview` | 22 | 200 |
| `gemini` | G35 | `gemini-3.8-flash` | 23 | 200 |
| `gemini` | G06 | `gemini-3.1-pro-preview` | 24 | 200 |
| `gemini` | G06 | `gemini-3.8-flash` | 25 | 200 |
| `gemini` | G49 | `gemini-3.1-pro-preview` | 26 | 200 |
| `gemini` | G49 | `gemini-3.8-flash` | 27 | 200 |
| `gemini` | G50 | `gemini-3.1-pro-preview` | 28 | 200 |
| `gemini` | G50 | `gemini-3.8-flash` | 29 | 200 |
| `gemini` | G54 | `gemini-3.1-pro-preview` | 30 | 200 |
| `gemini` | G54 | `gemini-3.8-flash` | 31 | 200 |
| `gemini` | G28 | `gemini-3.1-pro-preview` | 32 | 200 |
| `gemini` | G28 | `gemini-3.8-flash` | 33 | 200 |
| `gemini` | G37 | `gemini-3.1-pro-preview` | 34 | 200 |
| `gemini` | G37 | `gemini-3.8-flash` | 35 | 200 |
| `gemini` | G38 | `gemini-3.1-pro-preview` | 36 | 200 |
| `gemini` | G38 | `gemini-3.8-flash` | 37 | 200 |
| `gemini` | G20 | `gemini-3.1-pro-preview` | 38 | 200 |
| `gemini` | G20 | `gemini-3.8-flash` | 39 | 200 |
| `gemini` | G19 | `gemini-3.1-pro-preview` | 40 | 200 |
| `gemini` | G19 | `gemini-3.8-flash` | 41 | 200 |
| `gemini` | G01 | `gemini-3.1-pro-preview` | 42 | 200 |
| `gemini` | G01 | `gemini-3.8-flash` | 43 | 200 |
| `gemini` | G59 | `gemini-3.1-pro-preview` | 44 | 200 |
| `gemini` | G59 | `gemini-3.8-flash` | 45 | 200 |
| `gemini` | G34 | `gemini-3.1-pro-preview` | 46 | 200 |
| `gemini` | G34 | `gemini-3.8-flash` | 47 | 200 |
| `gemini` | G12 | `gemini-3.1-pro-preview` | 48 | 200 |
| `gemini` | G12 | `gemini-3.8-flash` | 49 | 200 |
| `xai_trial` | T01 | `grok-4.6` | 53 | 200 |
| `xai` | G46 | `grok-4.7` | 57 | 200 |
| `xai` | G46 | `grok-4.6` | 58 | 200 |
| `xai` | G25 | `grok-4.7` | 59 | 200 |
| `xai` | G25 | `grok-4.6` | 60 | 200 |
| `xai` | G57 | `grok-4.7` | 61 | 200 |
| `xai` | G57 | `grok-4.6` | 62 | 200 |
| `xai` | G13 | `grok-4.7` | 63 | 200 |
| `xai` | G13 | `grok-4.6` | 64 | 200 |
| `xai` | G60 | `grok-4.7` | 65 | 200 |
| `xai` | G60 | `grok-4.6` | 66 | 200 |
| `xai` | G32 | `grok-4.7` | 67 | 200 |
| `xai` | G32 | `grok-4.6` | 68 | 200 |
| `xai` | G35 | `grok-4.7` | 69 | 200 |
| `xai` | G35 | `grok-4.6` | 70 | 200 |
| `xai` | G06 | `grok-4.7` | 71 | 200 |
| `xai` | G06 | `grok-4.6` | 72 | 200 |
| `xai` | G49 | `grok-4.7` | 73 | 200 |
| `xai` | G49 | `grok-4.6` | 74 | 200 |
| `xai` | G50 | `grok-4.7` | 75 | 200 |
| `xai` | G50 | `grok-4.6` | 76 | 200 |
| `xai` | G54 | `grok-4.7` | 77 | 200 |
| `xai` | G54 | `grok-4.6` | 78 | 200 |
| `xai` | G28 | `grok-4.7` | 79 | 200 |
| `xai` | G28 | `grok-4.6` | 80 | 200 |
| `xai` | G37 | `grok-4.7` | 81 | 200 |
| `xai` | G37 | `grok-4.6` | 82 | 200 |
| `xai` | G38 | `grok-4.7` | 83 | 200 |
| `xai` | G38 | `grok-4.6` | 84 | 200 |
| `xai` | G20 | `grok-4.7` | 85 | 200 |
| `xai` | G20 | `grok-4.6` | 86 | 200 |
| `xai` | G19 | `grok-4.7` | 87 | 200 |
| `xai` | G19 | `grok-4.6` | 88 | 200 |
| `xai` | G01 | `grok-4.7` | 89 | 200 |
| `xai` | G01 | `grok-4.6` | 90 | 200 |
| `xai` | G59 | `grok-4.7` | 91 | 200 |
| `xai` | G59 | `grok-4.6` | 92 | 200 |
| `xai` | G34 | `grok-4.7` | 93 | 200 |
| `xai` | G34 | `grok-4.6` | 94 | 200 |
| `xai` | G12 | `grok-4.7` | 95 | 200 |
| `xai` | G12 | `grok-4.6` | 96 | 200 |

## Missing answers

| bundle | question | model |
|---|---|---|
| `openai` | G57 | `gpt-5.5` |
| `openai` | G57 | `gpt-5.4-mini` |
| `openai` | G13 | `gpt-5.5` |
| `openai` | G60 | `gpt-5.5` |
| `openai` | G32 | `gpt-5.5` |
| `openai` | G32 | `gpt-5.4-mini` |
| `openai` | G35 | `gpt-5.5` |
| `openai` | G35 | `gpt-5.4-mini` |
| `openai` | G06 | `gpt-5.5` |
| `openai` | G06 | `gpt-5.4-mini` |
| `openai` | G49 | `gpt-5.5` |
| `openai` | G49 | `gpt-5.4-mini` |
| `openai` | G50 | `gpt-5.5` |
| `openai` | G50 | `gpt-5.4-mini` |
| `openai` | G54 | `gpt-5.5` |
| `openai` | G54 | `gpt-5.4-mini` |
| `openai` | G28 | `gpt-5.5` |
| `openai` | G28 | `gpt-5.4-mini` |
| `openai` | G37 | `gpt-5.5` |
| `openai` | G37 | `gpt-5.4-mini` |
| `openai` | G38 | `gpt-5.5` |
| `openai` | G38 | `gpt-5.4-mini` |
| `openai` | G20 | `gpt-5.5` |
| `openai` | G20 | `gpt-5.4-mini` |
| `openai` | G19 | `gpt-5.5` |
| `openai` | G19 | `gpt-5.4-mini` |
| `openai` | G01 | `gpt-5.5` |
| `openai` | G01 | `gpt-5.4-mini` |
| `openai` | G59 | `gpt-5.5` |
| `openai` | G59 | `gpt-5.4-mini` |
| `openai` | G34 | `gpt-5.5` |
| `openai` | G34 | `gpt-5.4-mini` |
| `openai` | G12 | `gpt-5.5` |
| `openai` | G12 | `gpt-5.4-mini` |
| `openai_redo` | G46 | `gpt-5.5` |
| `openai_redo` | G46 | `gpt-5.4-mini` |
| `openai_redo` | G25 | `gpt-5.5` |
| `openai_redo` | G25 | `gpt-5.4-mini` |
| `openai_redo` | G57 | `gpt-5.5` |
| `openai_redo` | G57 | `gpt-5.4-mini` |
| `openai_redo` | G13 | `gpt-5.5` |
| `openai_redo` | G13 | `gpt-5.4-mini` |
| `openai_redo` | G60 | `gpt-5.5` |
| `openai_redo` | G60 | `gpt-5.4-mini` |
| `openai_redo` | G32 | `gpt-5.5` |
| `openai_redo` | G32 | `gpt-5.4-mini` |
| `openai_redo` | G35 | `gpt-5.5` |
| `openai_redo` | G35 | `gpt-5.4-mini` |
| `openai_redo` | G06 | `gpt-5.5` |
| `openai_redo` | G06 | `gpt-5.4-mini` |
| `openai_redo` | G49 | `gpt-5.5` |
| `openai_redo` | G49 | `gpt-5.4-mini` |
| `openai_redo` | G50 | `gpt-5.5` |
| `openai_redo` | G50 | `gpt-5.4-mini` |
| `openai_redo` | G54 | `gpt-5.5` |
| `openai_redo` | G54 | `gpt-5.4-mini` |
| `openai_redo` | G28 | `gpt-5.5` |
| `openai_redo` | G28 | `gpt-5.4-mini` |
| `openai_redo` | G37 | `gpt-5.5` |
| `openai_redo` | G37 | `gpt-5.4-mini` |
| `openai_redo` | G38 | `gpt-5.5` |
| `openai_redo` | G38 | `gpt-5.4-mini` |
| `openai_redo` | G20 | `gpt-5.5` |
| `openai_redo` | G20 | `gpt-5.4-mini` |
| `openai_redo` | G19 | `gpt-5.5` |
| `openai_redo` | G19 | `gpt-5.4-mini` |
| `openai_redo` | G01 | `gpt-5.5` |
| `openai_redo` | G01 | `gpt-5.4-mini` |
| `openai_redo` | G59 | `gpt-5.5` |
| `openai_redo` | G59 | `gpt-5.4-mini` |
| `openai_redo` | G34 | `gpt-5.5` |
| `openai_redo` | G34 | `gpt-5.4-mini` |
| `openai_redo` | G12 | `gpt-5.5` |
| `openai_redo` | G12 | `gpt-5.4-mini` |

## Votes

The vote of each model to each selected question, read from the raw answers in the bundles by the rules of [`ENCLAVE_FETCH.md`](../../ENCLAVE_FETCH.md) section 7 (Reading the answers, Counting the votes), with the options of `datasets/grounding-60-en/questions.json`. A blank cell is a missing vote.

| question | `claude-opus-5-5` | `claude-sonnet-5-5` | `gemini-3.1-pro-preview` | `gemini-3.8-flash` | `grok-4.6` | `grok-4.7` |
|---|---|---|---|---|---|---|
| G46 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G25 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G57 | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted |
| G13 | supported | supported | supported | supported | supported | supported |
| G60 | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted |
| G32 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G35 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G06 | supported | supported | supported | supported | supported | supported |
| G49 | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted |
| G50 | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted |
| G54 | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted |
| G28 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G37 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G38 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G20 | supported | supported | supported | supported | supported | supported |
| G19 | supported | supported | supported | supported | supported | supported |
| G01 | supported | supported | supported | supported | supported | supported |
| G59 | contradicted | contradicted | contradicted | contradicted | contradicted | contradicted |
| G34 | not_supported | not_supported | not_supported | not_supported | not_supported | not_supported |
| G12 | supported | supported | supported | supported | supported | supported |

## Missing votes

None: every counted answer gave a vote.

## The measurement

`yoriai-measure-v2` ([`SPEC.md`](../../SPEC.md) sections 1 to 8) over the 20 selected questions and 6 models:

- Effective voters: 1.000 of 6.
- Item baseline: 1.000 (95% range 1.000 to 1.000).
- Against the people's labels (`datasets/grounding-60-en/people_counts.json`, 20 of the questions have one): majority accuracy 0.950, mean error phi 1.000, Kish effective voters 1.000.

## Compared with the council's earlier calls

The same models were asked every question before, in 3 rounds, each round in its own calls, through the attestor of [`WITNESS.md`](../../WITNESS.md). For the questions selected here:

| model | votes here | same as round 1 | same as all three rounds | same as no round |
|---|---|---|---|---|
| `claude-opus-5-5` | 20 | 20 | 20 | 0 |
| `claude-sonnet-5-5` | 20 | 20 | 20 | 0 |
| `gemini-3.1-pro-preview` | 20 | 20 | 20 | 0 |
| `gemini-3.8-flash` | 20 | 20 | 20 | 0 |
| `grok-4.6` | 20 | 20 | 20 | 0 |
| `grok-4.7` | 20 | 20 | 20 | 0 |

The council on the same questions: round 1, effective voters 1.000, majority accuracy 0.950; round 2, effective voters 1.000, majority accuracy 0.950; round 3, effective voters 1.000, majority accuracy 0.950.

## Check it yourself

From the root of this repository, Python 3.9 or later, standard library only, no network:

```bash
python3 python/yoriai_enclave_fetch.py check records/enclave-fetch-h980799-20261219_20261220/publish/bundle_anthropic_trial.json records/enclave-fetch-h980799-20261219_20261220/publish/check_policy.json
python3 python/yoriai_enclave_fetch.py votes records/enclave-fetch-h980799-20261219_20261220/publish/bundle_anthropic.json records/enclave-fetch-h980799-20261219_20261220/publish/check_policy.json datasets/grounding-60-en/questions.json
```

It ends with the verdict in the table. Each bundle carries the boot's records, Google's attestation token, the plan log and the log's proofs; `SHA256SUMS` lists every file of `publish/`.

## What this does not show

- The attestation rests on Google's token and, when the policy holds Intel's collateral, on Intel's root: it says which image ran, not that the image's code is right. The image is built from this repository; read `enclave/fetch/`.
- The log is trusted as far as its witnesses: the policy asks for 3 cosigner(s) of 6 pinned witnesses.
- The providers' answers are what their servers sent; the record does not say how a model came to them, and a model may answer differently another time.
- The questions are drawn from one public set; the numbers here are about this run, not about the models in general.

