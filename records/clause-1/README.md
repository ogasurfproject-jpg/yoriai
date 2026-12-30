# The first clause: what came out

The plan was public before the judges were asked: [`PLAN.md`](PLAN.md). The case is made up.

On Linux on x86-64, on Linux on ARM and on Windows the four small judges came to the same record, byte for byte ([the run](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/52666245670), 2026-12-30), and so to one ruling:

| | |
|---|---|
| Decided | `broken`, the answer that the plan had fixed beforehand |
| Votes | 4 of 4 with the owner heard first, 4 of 4 with the painter heard first |
| The record | [`record.json`](record.json), `67654c7cf776edc58307267daffcf378a2549e136161187ccede5ac97c3d92d9` |
| The ruling | [`ruling.json`](ruling.json), `000a5ccbeefac87e84266e3e88392f39566c33f8c5631131b4342aeba4ca9b93` |

Nobody has to believe the table. This asks every judge again on your own computer, about 10 GB and a quarter of an hour, and ends in `RULING_CHECKED`:

    npx yoriai clause --check ruling.json clause.json statements.json record.json

With `--draw 0` it asks nobody, and says only that the ruling follows from the record. The Python package works the ruling out of the record with a program of its own:

    yoriai clause ruling clause.json statements.json record.json

One made-up case shows that two sides can get the same ruling. It does not show how often such rulings are right: that is what [`records/council-3`](../council-3/PLAN.md) is for.
