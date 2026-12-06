# yoriai-convert-v1

The votes of a judge panel, read from the files that evaluation tools write.

Teams already run panels of AI judges inside their evaluation tools: several `llm-rubric` graders in promptfoo, `model_graded_qa` with a list of grader models in Inspect AI, or several metrics or classifiers on different models in DeepEval. This method reads the file such a run leaves and returns the `votes` object of `yoriai-measure-v2` ([`SPEC.md`](SPEC.md), section 1), so the panel can be measured as it is, without retyping a label.

Two reference implementations follow it: `python/yoriai_convert.py` and `js/convert.js`. The file `vectors/convert-v1.json` holds 47 cases, 12 of them errors, built from real output of promptfoo 0.127.0, inspect-ai 0.3.295 and deepeval 4.3.7 (the runs are in [`integrations/`](integrations/)) and from edits of it. An implementation conforms for a tool when it returns the same votes, compared as JSON values, and the same error texts for every case of that tool's format (`promptfoo`, `inspect`, `deepeval`). Section 6 (DeepEval) was added in YORIAI 0.16.4; sections 1 to 5 and their 31 cases did not change. In YORIAI 0.16.5, section 6.3 reads the labels of a multi-label classifier as DeepEval 4.3.7 writes them, with the evaluation model on the first label only; before, such a classifier voted its first label where it gave two. Two cases fix it, one from a real run (`run4` of [`integrations/deepeval/make_runs.py`](integrations/deepeval/make_runs.py)); the 45 earlier cases did not change.

Words: MUST and MUST NOT are normative. "Sorted" always means sorted by Unicode code point.

## 1. Labels

A verdict becomes a label as follows: a string as it is; `true` and `false` as `"true"` and `"false"`; a number that is whole and at most 2^53 in size as the integer it is (`1.0` gives `"1"`); any other finite number with three decimals, as `yoriai-measure-v2` writes numbers (`0.5` gives `"0.500"`). Anything else (null, NaN, an infinity, a list, an object, a number beyond 2^53) is no vote: that judge did not answer that question.

A "whole number" below is a number with no fraction, at most 2^53 in size; `true` and `false` are not numbers. A "name" is a string that is not empty, taken as it is. "Missing" means absent or `null`. Two JSON values are "equal" when they are the same value: key order does not matter, `1` and `1.0` are the same number, and `false` is not `0` (nor `true` `1`).

## 2. Names of voters

Each method below gives every voter a name. Where two different voters would get the same name, each of them MUST be named `<name> #<n>`, numbered 1, 2, ... in the order the voters were first met. The order is fixed by the files: the order of results and samples, the order of component results inside a result, the order of a panel's votes, and the sorted order of the scorer keys of a sample.

Voters are named first; then a voter with no vote at all is left out (its name still counted above). When no voter is left, the conversion fails with `no judges: ` followed by the reason of the method.

## 3. promptfoo

### 3.1 The file

The input is the file written by `promptfoo eval -o results.json`. The results are `results.results` when `results` is an object holding a list `results`; else `results` when it is a list; else the input itself when it is a list. Otherwise the conversion fails with `not a promptfoo results file: no list of results (write one with promptfoo eval -o results.json)`.

### 3.2 Questions

Each result is one output graded by the judges: one test, under one prompt and one provider. Its question is `t<testIdx>`, or, when the variable `question_var` is given, the label (section 1) of that test variable in the result's `vars`. When any result has a `promptIdx` that is not missing and not 0, every question gets `.p<promptIdx>` appended (a missing `promptIdx` counts as 0); promptfoo numbers each pair of prompt and provider with its own `promptIdx`. A question met a second time becomes `<question>#2`, a third time `#3`, and so on.

Errors, in this order for each result: `result <k> is not an object`; `result <k> has no testIdx` when `testIdx` is not a whole number; `result <k> has no test variable <question_var>` when `vars` has no such variable or its label (section 1) is no vote or the empty string; `result <k> has a promptIdx that is not a whole number`. Here `<k>` counts results from 0.

### 3.3 Judges and their votes

A judge is a component result (an entry of `gradingResult.componentResults`) whose `assertion.type`, without a leading `not-`, is one of the model-graded types: `llm-rubric`, `model-graded-closedqa`, `model-graded-factuality`, `factuality`, `g-eval`, `search-rubric`, `agent-rubric`, `answer-relevance`, `context-faithfulness`, `context-recall`, `context-relevance`, `conversation-relevance`. Other assertions (`contains`, `is-json`, ...) are not judges.

The judges of a result are the judges among its `gradingResult.componentResults`, in the order of that list. A component result that is not a judge and holds a list of component results of its own (as an `assert-set` does) is walked into at its place in the order, at any depth, and each judge inside it is taken unless it is equal (section 1) to one of the judges of the top-level list: promptfoo lists the members of a set both inside it and at the top level, and a judge MUST count once.

A judge's name is the first of these that is a name (section 1): its assertion's `metric`; its `provider`, when that is a string; the `label`, then the `id`, of its `provider`, when that is an object. When none is, the name is its type (without `not-`). Two judges of the same result with the same name are the first and the second of that name (section 2 then numbers them); the same position in every result is the same judge.

A judge's vote is `"pass"` when the component result's `pass` is `true`, and `"fail"` when it is `false`. There is no vote when `pass` is not a boolean, or when the component result's `metadata.graderError` is `true` (as promptfoo marks it; any other value does not count): the grader did not answer, and its verdict is not a judgement. The verdict of a negated assertion (`not-llm-rubric`) is the vote as promptfoo recorded it.

When no vote is found: `no judges: the results hold no model-graded assertion (llm-rubric and the like) with a verdict`.

## 4. Inspect AI

### 4.1 The log

The input is an eval log as JSON: a log written with `--log-format json`, or the output of `inspect log dump LOG.eval` (the `.eval` format compresses its members with a method that many standard libraries cannot read). Its `samples` MUST be a non-empty list; otherwise the conversion fails with `not an Inspect AI eval log with samples (write it with --log-format json, or run inspect log dump LOG.eval)`.

When `scorers`, a list of score keys, is given, every key in it MUST appear among the samples' scores; otherwise the conversion fails with `no scores named <the missing keys, joined by ", "> in the log (it has <the keys present, sorted, joined by ", ", or none>)`. Only those keys are read.

### 4.2 Questions

Each sample is a question: its `id` when that is a string, or the whole number it is. When any sample has an `epoch` that is not missing and not 1, every question gets `#<epoch>` appended (a missing `epoch` counts as 1). Errors, in this order for each sample: `sample <n> is not an object`; `sample <n> has no id` when the id is neither a name nor a whole number; `sample <id> has an epoch that is not a whole number`; `sample <question> appears twice`. Here `<n>` counts samples from 0, `<id>` is the question before `#<epoch>`, and `<question>` the question with it.

### 4.3 Scorers, panels and names

The scorers of the log are the objects in the list `eval.scorers`, in order. Each has the key its scores carry: its `score_name` when that is a name; else its `name` (a scorer with neither is skipped), or, when an earlier scorer of the list already has that key, the first of `name1`, `name2`, ... that none has, as Inspect makes them unique. When two scorers have the same key, the later one is the one meant. The models of a scorer are its `options.model`, as a list (a value that is not a list is a list of one; a missing one, none); each entry is a name, or an object whose `model` is a name. When any entry is neither, the scorer has no models.

For each sample, the entries of its `scores` object are read in the sorted order of their keys; an entry that is not an object is skipped:

- A score whose `metadata.panel.votes` is a list was reduced from a panel (`model_graded_qa` or `model_graded_fact` with a list of models: Inspect keeps the panel's votes there, in the order of the models). Each position i (from 0) of that list is a voter, the same voter in every sample, and the vote is the label of the value there; a `null` vote (a grader that failed) is no vote. The voter is named, when it is first met, by the i-th model of the scorer when the scorer has exactly as many models as that list has votes, else `<key>[<i + 1>]`. The reduced value of the score is not a voter: a majority is not a judge.
- Any other score is one voter, named by the scorer's model when the scorer has exactly one, else by its key. Its vote is the label of its `value`.

When no vote is found: `no judges: the log holds no scores with a value`.

## 5. What the votes are, and what they are not

- The tools' own aggregates are not voters: an `assert-set` threshold, a reduced panel score, a test's overall pass. The members that cast them are.
- Every model-graded assertion is a voter. When one judge grades several criteria, each criterion counts as its own voter: give each a `metric` so that its name says which.
- Inspect cannot say which scorers are model judges and which are rules (`match`, `includes`). Every scorer is read unless `scorers` names the ones to read.
- Neither file holds correct answers for the judges' verdicts. Give `gold` separately, keyed by the questions above; with `question_var` (promptfoo) or the sample ids (Inspect) the keys are your own.
- The conversion changes no verdict. A judge that answered with an error has no vote rather than a wrong one.

## 6. DeepEval

### 6.1 The file

The input is a DeepEval test run as JSON: the `test_run_<time>.json` that DeepEval writes to the folder given as `results_folder` (in `DisplayConfig`) or as `DEEPEVAL_RESULTS_FOLDER`, or its snapshot of the last run, `.deepeval/.latest_run_full.json`. At least one of `testCases` and `conversationalTestCases` MUST be a list; otherwise the conversion fails with `not a DeepEval test run (save one with DisplayConfig(results_folder=...) or DEEPEVAL_RESULTS_FOLDER)`. A missing one, or one that is not a list, counts as empty.

### 6.2 Questions

The test cases are those of `testCases`, then those of `conversationalTestCases`, each list in its order. Each test case is a question, named by its `name`. A name met a second time becomes `<name>#2`, a third time `#3`, and so on.

Errors, in this order for each test case: `test case <k> is not an object`; `test case <k> has no name` when `name` is not a name. Here `<k>` counts the test cases from 0 over both lists, in the order above.

### 6.3 Judges and their votes

The judges of a test case are, in this order, the entries of its `metricsData` and then the classifiers among the entries of its `classifications` (a missing list, or one that is not a list, counts as empty), counting only the entries that are objects whose `name` and `evaluationModel` are both names. An entry that names no evaluation model (a rule, such as an exact match) is not a judge; a custom metric that calls a model counts when it sets `evaluation_model`.

A judge's name is its `name`, a space, and its `evaluationModel` in parentheses: `Correctness [GEval] (gpt-4.1)`. Two judges of the same test case with the same name are the first and the second of that name (section 2 then numbers them); the same position in every test case is the same judge. The entries of `classifications` with the same name and evaluation model, for one test case, are one classifier: DeepEval allows one classifier of a name in a run. A classifier that gives several labels writes one entry for each and names its evaluation model on the first only, so an entry that names no evaluation model, directly after an entry of the classifier of the same name, is a further label of that classifier. Any other entry that names no evaluation model is not a judge, and it ends the classifier before it: a later entry of that name with no evaluation model is not read.

A metric's vote is `"pass"` when its `success` is `true`, and `"fail"` when it is `false`. There is no vote when `success` is not a boolean, or when its `error` is a name: DeepEval records a metric that failed to run as `success: false` with the error, and that is not a judgement.

A classifier's vote is its `label`, as it is, when exactly one of its entries for the test case has a `label` that is a name and none of them has an `error` that is a name. There is no vote when the classifier gave no label, or more than one: one test case, one choice. The `success` of a classifier, which compares its label with an expected one, is not read.

When no vote is found: `no judges: the test run holds no metric or classifier with an evaluation model and a verdict`.

### 6.4 What is not read

- A test case's own `success`, the run's `metricsScores`, `testPassed` and `testFailed` are aggregates, not judges.
- Scores are not read: a metric's verdict is its `success` against its own threshold, as DeepEval decided it.
- DeepEval's expected outputs are not right answers for the judges' verdicts. Give `gold` separately, keyed by the test case names.
