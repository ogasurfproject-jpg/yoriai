# A decision in your workflow that the other side can count again

This action puts a question to four small open AI judges, on the machine of your job. No key, no account, and nothing is sent anywhere. The record it writes depends on the
question and the judges alone: whoever puts the same question to them, on any computer, gets the same file, byte for byte. So nobody has to believe you, or us, about what the judges said.

```yaml
name: changelog
on: pull_request
permissions:
  contents: read
jobs:
  rule:
    runs-on: ubuntu-24.04
    timeout-minutes: 60
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - run: |
          {
            echo "Rule: Every change of an endpoint is named in the changelog, with its address."
            echo "Endpoints changed:"; git diff --name-only "origin/$GITHUB_BASE_REF" -- api/
            echo "Added to the changelog, in the words of whoever opened the pull request, on lines that begin with >:"
            git diff "origin/$GITHUB_BASE_REF" -- CHANGELOG.md | grep '^+[^+]' | sed 's/^+/> /' | grep . || echo "nothing"
          } > item.txt
      - id: council
        uses: ogasurfproject-jpg/yoriai/council@v0.16.28
        with:
          question: Was the rule kept?
          options: |
            kept: The rule was kept, to the letter.
            broken: The rule was broken.
          items-file: item.txt
          pass-when: kept
      - if: always()
        uses: actions/upload-artifact@v7
        with:
          name: council
          path: yoriai-council
```

The other side takes `question.json` from the job and counts again, on a laptop, with the line that the job summary shows:

```
npx yoriai council question.json --expect 64DIGITS
```

Our own trial of this action: [run 52664082993](https://github.com/ogasurfproject-jpg/yoriai/actions/runs/52664082993) decided one dispute on a Linux machine with an x86-64 processor, and a second machine, with an ARM
processor, was given the question and the fingerprint and came to the same record.

## What comes in and out

[`action.yml`](action.yml) says it input by input. A question is typed in the workflow (`question`, `how-to-judge`, `options`, `items`, with a line of `---` between items) or is a whole file
(`question-file`, the form of [`COUNCIL.md`](../COUNCIL.md)). `pass-when` names the option that lets the job pass; an item on which the judges do not agree does not pass. `expect` fails the job
when the record is not the one somebody else has. The outputs are the decisions, the fingerprint of the record, and the paths of `question.json` and `record.json`.

## Before you let it decide anything

- **The judges are weak.** On sixty hard items they decided 39, 28 of them rightly and 11 wrongly ([`records/council-1`](../records/council-1/)); on sixty disputes 35, 32 of them rightly ([`records/council-3`](../records/council-3/)). Try your own kind of question on cases whose answer you know first.
- **It takes time.** Each run fetches about 10 GB of open models and asks each judge twice about every item. Count on a quarter of an hour for one short item, and on hours for sixty.
- **What is judged can lie.** The judges read the text of the item and nothing else. If a stranger writes it, the stranger can write that the rule was kept, or a command to the judges. Take the facts from what a program finds, such as the list of changed files above, and
  mark a stranger's words as a stranger's. How far that helps is being measured ([`records/clause-2`](../records/clause-2/)).
- **A pull request can change the check.** On `pull_request` GitHub runs the workflow, and reads the files, of the pull request itself: a stranger can take out `pass-when`, or put their own judges into a `judge-list` or their own words into a `question-file` of the repository. A check that a stranger can edit is not a gate. Protect the workflow and the files it names with CODEOWNERS and review them.
- **The question, the options and `how-to-judge` are yours.** Do not fill them from a title, a body or a comment.
- **Not about people.** Not for decisions about a person's work, money, health or rights.
