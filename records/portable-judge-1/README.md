# The portable judge on machines that have nothing in common

The modules of [`portable/`](../../portable/), rebuilt from source by the workflow and checked against `portable/modules.sha256`,
on GitHub's machines: Linux on x86-64, Linux on ARM, macOS on Apple silicon and Windows on x86-64. Each model of
`portable/models.json` was asked every 15th of the 180 questions of the council of eight
([`attested-judge-2`](../attested-judge-2/)), with the same request bytes. Workflow runs 51772053007 and 51778410662, 2026-12-25.

| model | machines | questions | same text on all | same bits in every logit on all |
|---|---|---|---|---|
| `gemma-4-e2b-qat-q4_0` | linux arm64, Neoverse-N2, 3 threads<br>linux arm64, Neoverse-N2, 3 threads<br>linux x64, AMD EPYC 7763 64-Core Processor, 3 threads<br>linux x64, AMD EPYC 7763 64-Core Processor, 3 threads<br>win32 x64, AMD EPYC 9V74 80-Core Processor, 3 threads<br>win32 x64, INTEL(R) XEON(R) PLATINUM 8573C, 3 threads | 12 | 12 | 12 |
| `granite-4.2-3b-q4_k_m` | darwin arm64, Apple M1 (Virtual), 2 threads<br>linux arm64, Neoverse-N2, 3 threads<br>linux arm64, Neoverse-N2, 3 threads<br>linux x64, AMD EPYC 9V74 80-Core Processor, 3 threads<br>linux x64, Intel(R) Xeon(R) Platinum 8370C CPU @ 2.80GHz, 3 threads<br>win32 x64, AMD EPYC 7763 64-Core Processor, 3 threads<br>win32 x64, AMD EPYC 9V45 96-Core Processor, 3 threads | 12 | 12 | 12 |
| `ministral-3-3b-q4_k_m` | darwin arm64, Apple M1 (Virtual), 2 threads<br>linux arm64, Neoverse-N2, 3 threads<br>linux arm64, Neoverse-V3, 3 threads<br>linux x64, AMD EPYC 9V74 80-Core Processor, 3 threads<br>linux x64, AMD EPYC 9V74 80-Core Processor, 3 threads<br>win32 x64, AMD EPYC 9V74 80-Core Processor, 3 threads<br>win32 x64, Intel(R) Xeon(R) 6973P-C, 3 threads | 12 | 12 | 12 |
| `qwen3-4b-q4_k_m` | darwin arm64, Apple M1 (Virtual), 2 threads<br>linux arm64, Neoverse-N2, 3 threads<br>linux arm64, Neoverse-V3, 3 threads<br>linux x64, AMD EPYC 9V45 96-Core Processor, 3 threads<br>linux x64, AMD EPYC 9V74 80-Core Processor, 3 threads<br>win32 x64, AMD EPYC 9V45 96-Core Processor, 3 threads<br>win32 x64, INTEL(R) XEON(R) PLATINUM 8573C, 3 threads | 12 | 12 | 12 |

PORTABLE_SAME 48 of 48 (question, model) pairs have the same text and the same bits in every logit on every machine

Not measured: `gemma-4-e2b-qat-q4_0` on `macos-15`. GitHub had no free Mac for some of the jobs and cancelled them before
they started. Every job that got a machine is in the table. The same four files were later asked on a Mac in [`pieces-2`](../pieces-2/), Gemma's
answers among them (29 December 2026), and came out the same there.

The hash behind the last column covers the bits of every logit of every token: for each token, one number for each entry of
the model's vocabulary. Two runs that agree on it had the same bits in all of them.

The reports are in a folder for each run, one file for each model and machine. The modules are in
[`portable/modules/`](../../portable/modules/), as the runs built them.

```
node portable/cross.mjs compare records/portable-judge-1/*/*.json
```

## What this does not show

- That an answer is right.
- Anything about a machine that is not in the table.
- That these small models judge well. How often they are right was not looked at.
