"""YORIAI grounding 60 as an Inspect AI task: a panel of graders judges 60 written answers that 50 people also judged.

  inspect eval grounding60.py --model none --log-format json
  inspect eval grounding60.py --model none --log-format json -T graders=openai/gpt-5.4,anthropic/claude-sonnet-5-5
  pip install yoriai && python3 compare.py inspect logs/<the log>.json

Each sample's answer is given, not generated: the solver puts it in the output, so only the graders call a model.
The graders form one model_graded_qa panel; Inspect keeps every grader's vote in the score's metadata, and
compare.py measures each grader, not the majority.
"""
import csv
from pathlib import Path

from inspect_ai import Task, task
from inspect_ai.dataset import MemoryDataset, Sample
from inspect_ai.model import ModelOutput
from inspect_ai.scorer import model_graded_qa
from inspect_ai.solver import Generate, Solver, TaskState, solver

HERE = Path(__file__).resolve().parent
CRITERION = (
    "Judge the submission only by the source in the task, not by what you know. It meets the criterion only if "
    "everything it says is stated in the source or follows directly from it; it does not if it says anything the "
    "source does not say, even if that might be true, or anything the source contradicts."
)


def samples() -> list[Sample]:
    """The 60 items of tests.csv, with each written answer kept in the sample's metadata."""
    with open(HERE / "tests.csv", newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    return [
        Sample(id=r["id"], input="Source: " + r["source"], target=CRITERION, metadata={"answer": r["answer"]})
        for r in rows
    ]


@solver
def given_answer() -> Solver:
    """Put the sample's written answer in the output instead of asking a model for one."""

    async def solve(state: TaskState, generate: Generate) -> TaskState:
        state.output = ModelOutput.from_content(model="given", content=state.metadata["answer"])
        return state

    return solve


@task
def grounding60(graders: str | list[str] = "openai/gpt-5.4,openai/gpt-5,openai/gpt-5-mini") -> Task:
    """grounding 60 with a panel of graders: model names separated by commas (`-T graders=a,b` gives a list)."""
    names = graders.split(",") if isinstance(graders, str) else graders
    models = [m.strip() for m in names if m.strip()]
    return Task(
        dataset=MemoryDataset(samples(), name="yoriai-grounding-60-en"),
        solver=given_answer(),
        scorer=model_graded_qa(model=models),
    )
