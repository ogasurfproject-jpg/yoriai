# Moving from a clause of version 1 to version 2

A draft, with [`CLAUSE2.md`](CLAUSE2.md). Nothing here changes a clause of version 1.

## A clause of version 1 keeps working

A clause of version 1 (`"format": "yoriai-clause-v1"`) is read, asked and checked by the programs of version 1, as before, and its fingerprint does not change. The programs of version 2 refuse it, and the programs of version 1 refuse a clause of version 2: each version reads only its own files, so that nobody gets a ruling by rules the two sides did not agree on. Two sides who agreed on a clause of version 1 keep it until they both agree on a new one.

## What two sides do to move

1. Make a clause of version 2: `node portable/clause2.mjs --new`, or take the clause of version 1, set `format` to `yoriai-clause-v2`, and add `"way": {"name": "w0", "sha256": "..."}` after `judges`, with the SHA-256 that WAYS.md lists for `w0`. Way `w0` asks the judges exactly as version 1 does.
2. Run `node portable/clause2.mjs read clause.json`: it says how much room the clause leaves for what the two sides will say. The clause is refused when that is less than 600.
3. Leave out of the clause the two rules that the question now says by itself, if the clause repeats them: that what only one side says is a claim also when it says the other side agreed, and that a duty whose day had not come is not part of the question unless the clause says otherwise. Keeping them does no harm; it only takes room.
4. Both sides agree on the new clause, as on the first one. Its fingerprint is new.

## What changes when there is a dispute

- `fit` says before both sides agree on the file how full every request is, by the count of CLAUSE2.md, section 4. Statements over the room are refused.
- What both sides say reaches the judges quoted, like what each side says.
- Text can be pasted as it is. Tabs, the line ends of Windows and characters nobody sees, which version 1 refuses, are made plain, and `question` says what was changed.
- No line is refused for what it says. Version 1 refuses a statement with a heading of the case, such as `The painter says: ...`; version 2 quotes it as the words of the side that wrote it, and the watch points it out.
- What one side says stands under `One side, called "The painter", says:`, and not under `The painter says:`, so that no name can pass for the agreement or for both sides.
- The ruling is `yoriai-ruling-v2` and names the way.

## What a reader of an old ruling does

Nothing. A ruling of version 1 is checked with `portable/clause.mjs --check`, against the clause, the statements and the record of version 1, as before.

## Of the 171 cases that test version 1

Written as version 2 (the same texts, the format names of version 2, way `w0`), 150 end as before, and 21 end otherwise:

- 9 statements that version 1 refuses are taken: 7 hold a heading of the case, one a character that nobody sees, and one a mark that version 1 calls a change of speaker.
- 7 clauses that version 1 refuses for a tab, a hidden character, a line separator or such a mark are made plain and taken.
- 2 clauses with a purpose as long as version 1 has room for are refused: the question of version 2 adds more words to it.
- 3 records made by hand for version 1 are refused for another reason: they hold the question of version 1, which is not the question of version 2, so the record no longer answers the question before its judges are compared.
