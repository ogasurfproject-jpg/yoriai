# Your judges against 50 people: grounding 60 in promptfoo and Inspect AI

[grounding 60](../../datasets/grounding-60-en/) is 60 short sources, each with an answer written from it. Fifty people recruited on Prolific judged every answer: is it supported by the source? This folder runs your own judges on the same 60 answers, in promptfoo or in Inspect AI, and measures them against those people.

For one run you get:

- how many independent judgements your judges hold (effective voters), next to what the questions alone would give;
- each judge's accuracy against the people's majority, the majority's, and on how many questions every judge was wrong at once;
- how many people your judges' independence is worth, and whether their errors go together more than the people's difficulty explains.

The answers are given, not generated, so only the judges call a model. The commands below run in this folder of a clone:

```sh
git clone https://github.com/ogasurfproject-jpg/yoriai
cd yoriai/integrations/grounding-60
```

## promptfoo

```sh
export OPENAI_API_KEY=...
npx promptfoo@latest eval -o results.json        # promptfooconfig.yaml: three judges, 180 grading calls
pip install yoriai                               # Python 3.9+, standard library only
python3 compare.py promptfoo results.json
```

Each `llm-rubric` in [`promptfooconfig.yaml`](promptfooconfig.yaml) is a judge, named by its `metric`. Change or add judges there; any model-graded assertion counts. The `echo` provider returns each written answer as the output, and `tests.csv` keeps the item id in the variable `id`, which `compare.py` uses to name the questions.

## Inspect AI

```sh
inspect eval grounding60.py --model none --log-format json
inspect eval grounding60.py --model none --log-format json -T graders=openai/gpt-5.4,anthropic/claude-sonnet-5-5,google/gemini-3.1-pro-preview
python3 compare.py inspect logs/<the log>.json
```

[`grounding60.py`](grounding60.py) puts each written answer in the output (`--model none`: no model answers) and grades it with one `model_graded_qa` panel of the models in `graders`. Inspect keeps every grader's vote in the score's metadata, and each grader is measured, not the majority. With several epochs, `compare.py` reads epoch 1. A log in the `.eval` format: `inspect log dump LOG.eval > LOG.json` first.

## Publishing a result

`python3 compare.py promptfoo results.json --publish --out answer.json` measures on YORIAI's service instead, records the measurement in its public log with a signed receipt, and publishes the answer with a badge for a README ([`LOG.md`](../../LOG.md), section 9). The votes are sent but not published; a publication cannot be withdrawn. Without `--publish`, nothing leaves your machine.

## What the people's answers are, and the limits

- The people chose one of three labels: Supported, Not supported, Contradicted (the dataset's [`PREREGISTRATION.md`](../../datasets/grounding-60-en/PREREGISTRATION.md) gives their instructions and how ballots were counted). `compare.py` reads Supported as a pass and the other two as a fail. The gold answer of a question is the larger side; G45 and G46, where the 50 people split evenly that way, have none, so accuracy is over 58 questions.
- The judges here are not asked exactly what the people were asked: the rubric in both files restates the people's instructions for a pass or fail verdict.
- The people's majority is not the truth. Where people divide (the counts are in [`people.json`](people.json)), an item is hard, and a judge that differs from the majority there may still be reasonable.
- Sixty questions is a small sample: the numbers move with the questions. The baseline that keeps each question's mix of answers says how much of the agreement the questions alone explain.
- `tests.csv` and `people.json` are made from the dataset's `questions.json` and `people_counts.json` by [`make.py`](make.py), which changes no text and no count; `python3 make.py --check` confirms it.

Both files were run end to end with stand-in judges that answer from a fixed table (promptfoo 0.127.0, inspect-ai 0.3.295, yoriai 0.16.3). The data is CC BY 4.0, from YORIAI (Yakumo Co., Ltd.).
