// SPDX-License-Identifier: Apache-2.0
// What the modules import only to ask the judges, which the page never does: spawn and createInterface (node:child_process,
// node:readline), and the parts of portable/repeat.mjs and portable/judge.mjs. Each says so when it is called.
const no = (what) => () => { throw new Error(`${what}: the page does not ask the judges; npx yoriai clause does`); };
export const spawn = no("spawn"), createInterface = no("createInterface");
export const clock = no("clock"), moduleDir = no("moduleDir"), pinned = no("pinned"), weightsOf = no("weightsOf"), open = no("open"), cpuName = no("cpuName");
import { readFileSync } from "node:fs";
// the engines of this version, as portable/repeat.mjs reads them: the page keeps portable/signed_answers.json in its memory
export const pins = () => JSON.parse(readFileSync(new URL("../portable/signed_answers.json", import.meta.url), "utf8"));
