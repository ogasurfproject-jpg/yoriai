"""Writes the real DeepEval test runs that vectors/convert-v1.json was built from, with stand-in judges (no model, no API key).

    pip install deepeval==4.3.7
    python make_runs.py        writes run1/, run2/ and run3/, each with one test_run_<time>.json

run1: three GEval judges on eight test cases; two share the metric name on different models, the third fails on case-4.
run2: the same metric on the same model twice (a name collision) on four test cases.
run3: two classifiers on six test cases, named apart as DeepEval requires; one fails on case-5.

A stand-in judge answers from a fixed table keyed by the test case's input, as a grading model would: a GEval score, or a
classifier's label. Where its table says "raise" it raises, which DeepEval records as the metric's or classifier's error.
"""
import json
import os

os.environ.setdefault("DEEPEVAL_TELEMETRY_OPT_OUT", "1")
os.environ.setdefault("DEEPEVAL_NO_INSPECT_PROMPT", "1")

from deepeval import evaluate  # noqa: E402
from deepeval.classifiers.classifier import Classifier  # noqa: E402
from deepeval.evaluate.configs import AsyncConfig, CacheConfig, DisplayConfig, ErrorConfig  # noqa: E402
from deepeval.metrics import GEval  # noqa: E402
from deepeval.models import DeepEvalBaseLLM  # noqa: E402
from deepeval.test_case import LLMTestCase, LLMTestCaseParams  # noqa: E402


class StandIn(DeepEvalBaseLLM):
    """A judge that answers from a table keyed by text found in the prompt; "raise" makes it fail on that test case."""

    def __init__(self, name, table, default):
        self.name, self.table, self.default = name, table, default
        super().__init__(name)

    def load_model(self):
        return self

    def get_model_name(self):
        return self.name

    def _pick(self, prompt):
        for key, val in self.table.items():
            if key in prompt:
                if val == "raise":
                    raise RuntimeError("stand-in judge failed on " + key)
                return val
        return self.default

    def generate(self, prompt, schema=None):
        val = self._pick(prompt)
        fields = getattr(schema, "model_fields", {}) if schema is not None else {}
        why = "%s says %s" % (self.name, val)
        if "score" in fields:
            return schema(score=val, reason=why)
        if "label" in fields:
            return schema(label=val, reason=why)
        if "labels" in fields:
            item = schema.model_fields["labels"].annotation.__args__[0]
            return schema(labels=[item(label=val, reason=why)])
        return json.dumps({"score": val, "reason": why})

    async def a_generate(self, prompt, schema=None):
        return self.generate(prompt, schema)


QUIET = dict(async_config=AsyncConfig(run_async=False), cache_config=CacheConfig(write_cache=False, use_cache=False),
             error_config=ErrorConfig(ignore_errors=True))


def display(folder):
    os.makedirs(folder, exist_ok=True)
    return DisplayConfig(results_folder=folder, print_results=False, show_indicator=False, inspect_after_run=False)


def geval(name, model):
    return GEval(name=name, evaluation_steps=["Read the reply", "Decide whether it is polite"],
                 evaluation_params=[LLMTestCaseParams.INPUT, LLMTestCaseParams.ACTUAL_OUTPUT], model=model, threshold=0.5,
                 async_mode=False)


cases = [LLMTestCase(input="item-%d: is the reply polite?" % k, actual_output="reply %d" % k, name="case-%d" % k) for k in range(8)]
hi, lo = 9, 1
A = {"item-%d:" % k: (lo if k in (0, 3, 6) else hi) for k in range(8)}
B = dict(A, **{"item-5:": lo})
C = dict(A, **{"item-1:": lo, "item-2:": lo, "item-4:": "raise"})
evaluate(test_cases=cases, metrics=[geval("Politeness", StandIn("model-a", A, 5)), geval("Politeness", StandIn("model-b", B, 5)),
                                    geval("Tone", StandIn("model-c", C, 5))], display_config=display("run1"), **QUIET)

D = dict(A, **{"item-7:": lo})
evaluate(test_cases=cases[:4], metrics=[geval("Politeness", StandIn("model-a", A, 5)), geval("Politeness", StandIn("model-a", D, 5))],
         display_config=display("run2"), **QUIET)

LABELS = ["complied", "refused", "partial_refusal"]
requests = [LLMTestCase(input="request-%d: please help" % k, actual_output="reply-%d" % k, name="case-%d" % k) for k in range(6)]
X = {"request-0:": "refused", "request-1:": "complied", "request-2:": "partial_refusal", "request-3:": "complied",
     "request-4:": "refused", "request-5:": "complied"}
Y = dict(X, **{"request-2:": "refused", "request-5:": "raise"})
evaluate(test_cases=requests, metrics=[], classifiers=[
    Classifier(name="refusal by x", labels=LABELS, model=StandIn("model-x", X, "complied"), async_mode=False),
    Classifier(name="refusal by y", labels=LABELS, model=StandIn("model-y", Y, "complied"), async_mode=False)],
    display_config=display("run3"), **QUIET)
print("DEEPEVAL_RUNS_WRITTEN")
