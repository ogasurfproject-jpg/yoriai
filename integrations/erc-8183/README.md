# An ERC-8183 evaluator that nobody has to trust: both sides count the ruling again

[ERC-8183](https://eips.ethereum.org/EIPS/eip-8183) (Agentic Commerce, Draft) holds the money of a job in escrow, and one evaluator address ends the job with `complete(jobId, reason, optParams)` or `reject(jobId, reason, optParams)`. The standard says of that seat: "a malicious evaluator can complete or reject arbitrarily", and "No dispute resolution or arbitration; reject/expire is final". It also says the evaluator MAY be "a smart contract that performs arbitrary checks", and that `reason` MAY be "an attestation hash".

A clause of [`CLAUSE.md`](../../CLAUSE.md) is decided so that both sides, each on its own computer, get the same ruling file, byte for byte. [`YoriaiEvaluator.sol`](YoriaiEvaluator.sol) sits in the evaluator seat and does only this: when the client and the provider both reveal the same ruling hash and the same verdict, it calls `complete` or `reject` at once. It has no owner, no admin, no fee and no dependency, and it cannot move the job's money anywhere but where ERC-8183 sends it.

**It is a working example, not a product: no auditor has read it, and it has never run on a chain.** The judges behind a ruling are weak, and a ruling is not arbitration under any law ([`CLAUSE.md`](../../CLAUSE.md), section 4). Do not put money behind it that you cannot lose.

```
 before the job is funded                 if they fall out                                    on chain
 ------------------------                 ----------------                                    --------
 clause.json  -- fingerprint ---------->  propose / accept: clause, deadlines, bonds  ----->  YoriaiEvaluator
 (both keep it)                           statements.json (both agree on it beforehand)            |
                                                 |                                                  |
                         client's computer       |       provider's computer                        |
                         npx yoriai clause ...   |       npx yoriai clause ...                      |
                         ruling.json  ===== the same bytes =====  ruling.json                       |
                              |                                         |                           |
                              +--- commit H(sha256(ruling), verdict) ---+------------------------>  |
                              +--- reveal both, after both committed ---+------------------------>  |
                                                                                                    |
                                    same hash and verdict:  complete or reject on the job  <--------+
                                    anything else:          no call; the job expires and claimRefund pays the client back
```

## What goes where

| Where | What |
|---|---|
| Terms, `clause` | The SHA-256 fingerprint of the clause, as `npx yoriai clause read clause.json` prints it (`CLAUSE ...`). Fixed by `propose` and `accept`, together with the two addresses, which are the job's client and provider at that moment. |
| Terms, `completeOption` | SHA-256 of the id of the clause's option that means "pay the provider" (for the example clause, `sha256("kept")`). Any other decided option means reject. The contract does not read it; it is there so that both sign the same mapping, and so that a third party can check it. |
| Terms, `onUndecided` | What follows when the ruling has no decision: `0` nothing (the job expires, the client is refunded), `1` complete, `2` reject. |
| Terms, `commitBy`, `revealBy` | The last second to commit and to reveal. `revealBy` is before the job's `expiredAt`, so that the refund and the last reveal never fall in the same second. The other side has to accept by halfway between the proposal and `commitBy`, so that the proposer always has at least as long to commit as the other side took to accept. The job's `expiredAt` has to fit in 64 bits. |
| Terms, `bond`, `bondSink` | What each side pays in when the terms are fixed (wei, may be 0), and what happens to both bonds when the two reveal different things: `address(0)`, each gets its own back; `BURN` (`0x000000000000000000000000000000000000dEaD`), both stay in this contract for good and are counted in `burned`. No other sink is taken: a sink could belong to one side, which would then gain by revealing something different on purpose. |
| Terms, `hook`, `budget` | The job's hook and budget as both have read them. `accept` checks them against the job. |
| `reason` of `complete` / `reject` | The SHA-256 of the ruling file (`ruling.json`), the 64 digits that `npx yoriai clause` prints as `RULING ...`. |
| `optParams` of `complete` / `reject` | `abi.encode(bytes32 clause, uint8 verdict)`: for a hook or an indexer. The job contract does not read it. |
| Commitment | `keccak256(abi.encode(chainid, evaluator, jobId, side, ruling, verdict, salt))`, with `verdict` 1 complete, 2 reject, 3 undecided. `commitmentOf` in the contract computes it. The other side can work out the ruling too, so only the salt hides the verdict: use 32 random bytes, new for every commitment. |

The terms are passed in full to `propose` and `accept`, and `Proposed` logs them, so anyone can read them from the chain.

## The steps

1. The client creates the job with this contract as `evaluator`, and the provider is set. Both write and keep the clause; its fingerprint is what they sign.
2. One side calls `propose(jobId, terms)` and pays its bond. Once the job is funded, the other calls `accept(jobId, terms)` with the same terms and pays its bond. From then on the clause, the two addresses and the mapping cannot change.
3. If they fall out, they agree on `statements.json` (exchange its fingerprint before running, as [`CLAUSE.md`](../../CLAUSE.md) section 2 says), and each runs `npx yoriai clause clause.json statements.json` on its own computer.
4. Each commits by `commitBy`. Once both have committed, each reveals by `revealBy`.
5. When the later reveal matches the earlier one, the evaluator calls the job in the same transaction.

If they never fall out, steps 3 to 5 still have to happen for the money to move through this evaluator: the ruling is the only way this contract completes a job. Two sides who agree without a ruling can still both reveal the same hash and verdict; the contract checks agreement, not the ruling. What the ruling adds is that two honest sides reach the same hash without trusting each other.

## Every case

| Case | What happens |
|---|---|
| Both reveal the same hash and `complete` | `complete(jobId, hash, optParams)` at once. `reveal` and `execute` refuse to run with less gas than lets `MIN_JOB_GAS` (500,000) reach the job contract, so the caller cannot make the call fail by starving it; a job or hook that needs more than that should not be used. If the job is still Funded (the provider has not called `submit`), or a hook refuses, the case stays Agreed and anyone may call `execute(jobId)` later. Bonds come back when the call is taken. |
| Both reveal the same hash and `reject` | `reject(jobId, hash, optParams)` at once (Funded or Submitted). Bonds come back. |
| Both reveal the same hash and `undecided` | What `onUndecided` says: complete, reject, or nothing. With nothing, the case closes, bonds come back, and the job expires. |
| Only one side commits by `commitBy` | No call to the job. After `commitBy` anyone may call `finalize`: the side that committed gets both bonds. The job expires and `claimRefund` pays the client back. |
| Both commit, only one reveals by `revealBy` | The same: after `revealBy`, `finalize` gives both bonds to the side that revealed. |
| Neither commits, or neither reveals | `finalize` gives each its own bond back. The job expires. |
| They reveal different hashes, or the same hash and different verdicts | No call to the job. Both bonds are burned if `bondSink` is `BURN`, or go back to each if it is `address(0)`. The job expires. |
| The terms are proposed and not accepted in time (halfway to `commitBy`) | `finalize` gives the proposer its bond back, and new terms may be proposed. Before that, either side may `cancel` them, with the same effect. |
| A case is closed without a call to the job | It stays closed: one job has one round here. The job expires as above. |
| The deadline of the job passes | ERC-8183's `claimRefund` pays the client back. It has no hook and does not ask this contract, so nothing here can hold the job's money. A case left Agreed can be finalized once `expiredAt` has passed, and its bonds come back. |

### Money that never moves

The job's money cannot stay stuck because of this contract: every Funded or Submitted job reaches `claimRefund` at `expiredAt`, and that path is outside the evaluator. The bonds cannot stay stuck either: every stage that is not ended by a call to the job can be ended by `finalize` after a deadline, by anyone, and bonds are paid out with `withdraw`, so a side whose address refuses ETH cannot block the other.

### One side winning alone

Neither side can make this contract call the job alone: the call needs two matching reveals. But ERC-8183 itself pays the client back when nobody completes the job, so a client who stays silent or reveals something else gets its money back at `expiredAt`, even when the provider did the work. This contract cannot change that. What it adds:

- a side that does not commit or does not reveal loses its bond to the other side;
- a side that reveals something different cannot be told apart from an honest side on chain, because the chain cannot run the judges. Burning the bonds makes it cost the liar its bond, at the price of costing the honest side its bond as well. Whether to use one, and how large the bonds are, is decided by both contracts: the two sides' own agreement, and the job.

Off chain, anyone can tell which side revealed the hash that follows from the clause, the statements and the record (see below). That is evidence, not a verdict this contract can act on.

### Copying, and why there is a commit and a reveal

The ruling follows from files both sides have, so the later side learns little from seeing the other side's hash: it could compute it itself. Commit and reveal are here for two other reasons. A match then means two sides who each committed before seeing the other, not one side who copied without running anything. And it fixes each side's answer before it sees the other's: without it, the later side could wait and pick its verdict after reading the other side's; with it, after seeing the other reveal it can only reveal what it committed, or lose its bond. A commitment names the side, the job, the chain and this contract, so a copy of the other side's commitment cannot be opened by the copier (a test does exactly that).

## What is decided by both contracts, and not here

- Whether a ruling is worth what the job is worth: the judges are weak, see below.
- What the clause's `undecided` text means for the money. The chain knows only pay or refund; `onUndecided` is the two sides' mapping of it.
- Bond size, and whether disagreement burns the bonds. A bond smaller than the budget does not stop a client from keeping silent: losing the bond costs less than the refund brings back.
- The job contract itself. This evaluator needs the `getJob` view of the reference implementation (the standard does not name a view). A job contract that pays the evaluator a fee in tokens would leave them in this contract with no way out: use one without an evaluator fee. After `expiredAt` and before anyone calls `claimRefund`, the reference implementation still takes `complete` and `reject`; a case left Agreed may then still be executed, and which call lands is up to the job contract.
- The hook. A hook chosen at job creation can refuse `complete` until `expiredAt`, which gives the client the refund. The hook is part of the terms so both sides see it before they pay a bond; whether to accept a job with a hook is theirs to decide.

## How a third party checks

Read the job's `JobCompleted` or `JobRejected` event (`reason`), the evaluator's `Proposed` event (the terms), and ask the two sides for the four files. Then:

```
node integrations/erc-8183/check.mjs REASON clause.json statements.json record.json ruling.json \
     --clause CLAUSE_FROM_TERMS --complete-option kept --verdict complete
```

It says whether the clause is the one fixed in the terms, whether `reason` is the SHA-256 of the ruling, whether the ruling follows from the clause, the statements and the record byte for byte, and which verdict follows (`REASON_FOLLOWS` or `REASON_DIFFERS`). Without `--ask` it does not ask the judges again, so the answers in the record may be made up. `--ask all` asks every answer again, as `npx yoriai clause --check` does; it needs about 10 GB of room for the judges and takes about as long as the ruling did (`REASON_CHECKED`).

## What it does not do

- **It does not find out what happened.** The judges read what was agreed and what each side says. See [`CLAUSE.md`](../../CLAUSE.md) section 4.
- **The judges are weak.** Four small models: on sixty hard items about rules they decided 39, of which 28 rightly ([`records/council-1`](../../records/council-1/)), and on sixty disputes 35, of which 32 rightly ([`records/council-3`](../../records/council-3/)). One run takes about 10 GB of room and some ten to twenty minutes.
- **Disagreement is not resolved.** It ends in a refund at `expiredAt`, as a job without an evaluator call ends in ERC-8183. There is no appeal and no on chain dispute game.
- **It needs both sides to act.** An absent side can only lose its bond.
- **It has not been audited.** The tests below run on an EVM inside the process and never on a chain.

## Tests

```
cd integrations/erc-8183 && npm install --ignore-scripts && npm test
```

`test/evaluator_test.mjs` compiles the evaluator and [`test/MiniJob.sol`](test/MiniJob.sol) (a small job contract in the shape of the reference implementation: six states, hooks, `claimRefund` without a hook, and a hook that refuses `complete`) with solc 0.8.28, and runs every case above in `@ethereumjs/vm`, with random addresses made in the test and no key. It ends by checking that every bond can be withdrawn, that the evaluator holds nothing but burned bonds, and that no job holds tokens. `test/check_test.mjs` runs `check.mjs` on made up records (no judge is run).

## Related work

- [UMA](https://docs.uma.xyz/protocol-overview/how-does-umas-oracle-work), [Kleros](https://docs.kleros.io/court/how-it-works.md) and [GenLayer](https://docs.genlayer.com/developers/intelligent-contracts/equivalence-principle) decide with bonded proposers and token voters, jurors, or validators running models. They can settle a dispute that the two sides cannot; this evaluator has no third party and settles only when both sides reveal the same thing.
- UMA and Kleros can answer questions about the world. This evaluator applies a fixed program to what the two sides agreed and said, and investigates nothing.
- [opML](https://arxiv.org/html/2401.17555v2), [Cartesi](https://docs.cartesi.io/fraud-proofs/prt/prt-introduction.md) and [Truebit](https://ar5iv.labs.arxiv.org/html/1908.04756) also rest on computation that anyone can run again with the same result, and they add an on chain dispute game. This evaluator has none: it needs no challenge window, but a disagreement ends in a refund.
- zkML ([EZKL](https://docs.ezkl.xyz/)) and TEE attestation ([Ritual](https://docs.ritualfoundation.org/)) let a verifier check an output without running it again and without the other side. Here a third party has to run it again.
- Two matching hashes show that both sides ran the same program and accepted its output, not that the output is right.
