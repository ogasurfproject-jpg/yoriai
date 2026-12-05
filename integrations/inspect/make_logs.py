# Writes real Inspect AI eval logs with judge panels, using mockllm graders with fixed grades (no model, no API key).
# Made with inspect-ai 0.3.295: pip install inspect-ai==0.3.295, then python make_logs.py in an empty folder.

# mockllm estimates token counts with tiktoken. Where tiktoken cannot download its encoding (as on the machine where the
# logs in vectors/convert-v1.json were made), a stand-in counts instead; nothing yoriai-convert-v1 reads depends on it.
import tiktoken
try:
    tiktoken.get_encoding("o200k_base")
except Exception:
    class _Enc:
        def encode(self, text, **kw):
            return list(range(max(1, len(text) // 4)))
    tiktoken.get_encoding = lambda name: _Enc()

from inspect_ai import Task, eval
from inspect_ai.dataset import Sample
from inspect_ai.model import ModelOutput, get_model
from inspect_ai.scorer import model_graded_qa
from inspect_ai.solver import generate

N = 6
def grader(grades):
    return get_model("mockllm/model", custom_outputs=[ModelOutput.from_content(model="mockllm/model", content=f"The answer...\nGRADE: {g}") for g in grades])

samples = [Sample(id=f"s{k}", input=f"question {k}", target=f"answer {k}") for k in range(N)]
A = "CCICIC"; B = "CCICII"; C = "ICCCIC"

# Each run gets graders of its own: a mockllm grader gives each of its grades once.
def panel():
    """A panel inside one scorer: the majority of three graders, the votes kept in the score's metadata."""
    return Task(dataset=samples, solver=[generate()], scorer=model_graded_qa(model=[grader(A), grader(B), grader(C)]), name="panel")

def separate():
    """Three separate scorers, one grader each (model_graded_qa, model_graded_qa1, model_graded_qa2)."""
    return Task(dataset=samples, solver=[generate()], scorer=[model_graded_qa(model=grader(A)), model_graded_qa(model=grader(B)),
                                                              model_graded_qa(model=grader(C))], name="separate")

for make, fmt in [(panel, "json"), (panel, "eval"), (separate, "json")]:
    logs = eval(make(), model="mockllm/model", log_dir=f"logs_{fmt}", log_format=fmt, max_samples=1, display="none")
    print(make.__name__, fmt, logs[0].status, logs[0].location)
