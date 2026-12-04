"""yoriai: how many independent judgements a panel of AI judges holds (yoriai-measure-v2).

  yoriai measure INPUT.json                       the answer, offline (INPUT is the JSON the service takes)
  yoriai measure VOTES.csv [--gold GOLD.csv]      long format, one judgement per row: voter,question,label
                                                  (GOLD: question,label); JSON Lines works the same way
  yoriai measure ... --receipt                    measure at https://yoriai-ai.com, record it in the public log,
                                                  and check the signed receipt here (the input is sent)
  yoriai measure ... --out ANSWER.json            also write the answer to a file
  yoriai verify-receipt ANSWER.json [--request REQUEST.json]
                                                  check a receipt of the public log (the repository's own checker)
  yoriai verify-witness RECORD.json [--request REQUEST.json] [--live]
                                                  check a witnessed model call (yoriai-witness-v1)
  yoriai selftest                                 the repository's conformance checkers, on this package's files
  yoriai provenance                               the commit the files come from, and every SHA-256 checked
  yoriai version

Exit status: 0 when the command succeeded, 1 when a check failed or the input was refused, 2 on a usage error.
"""
import json
import sys

import yoriai


def _opts(argv, flags=()):
    pos, opts, i = [], {}, 0
    while i < len(argv):
        a = argv[i]
        if a in flags:
            opts[a] = True
            i += 1
        elif a.startswith("--"):
            if i + 1 >= len(argv):
                raise SystemExit("yoriai: %s needs a value" % a)
            opts[a] = argv[i + 1]
            i += 2
        else:
            pos.append(a)
            i += 1
    return pos, opts


def _input(path, opts):
    if path.lower().endswith(".json"):
        with open(path, encoding="utf-8") as f:
            args = json.load(f)
    else:
        args = {"votes": yoriai.votes_from_rows(yoriai.read_rows(path), opts.get("--voter", "voter"),
                                                opts.get("--question", "question"), opts.get("--label", "label"))}
    if "--gold" in opts:
        rows = yoriai.read_rows(opts["--gold"])
        args["gold"] = {str(r[opts.get("--question", "question")]): str(r[opts.get("--label", "label")])
                        for r in rows if str(r.get(opts.get("--label", "label")) or "") != ""}
    return args


def cmd_measure(argv):
    pos, opts = _opts(argv, flags=("--receipt",))
    if len(pos) != 1:
        print(__doc__.strip())
        return 2
    answer = yoriai.measure(_input(pos[0], opts), receipt=bool(opts.get("--receipt")), base=opts.get("--base", yoriai.BASE))
    text = json.dumps(answer, ensure_ascii=False, indent=2)
    if "--out" in opts:
        with open(opts["--out"], "w", encoding="utf-8") as f:
            f.write(text + "\n")
    print(text)
    return 1 if "error" in answer else 0


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    cmd, rest = (argv[0], argv[1:]) if argv else ("", [])
    try:
        if cmd == "measure":
            return cmd_measure(rest)
        if cmd == "verify-receipt" and rest:
            return yoriai._ref("yoriai_log").cmd_verify(rest)
        if cmd == "verify-witness" and rest:
            return yoriai._ref("yoriai_witness").main(["check"] + rest)
        if cmd == "selftest":
            ok, out = yoriai.selftest()
            print(out)
            return 0 if ok else 1
        if cmd == "provenance":
            p = yoriai.provenance()
            print(json.dumps(p, indent=2))
            if p["commit"] is None:
                return 0
            ok = not p["mismatched"] and not p["missing"]
            print("PROVENANCE_OK %d files, %s at %s" % (p["files"], p["repository"], p["commit"]) if ok else "PROVENANCE_FAILED")
            return 0 if ok else 1
        if cmd == "version":
            print("yoriai %s (%s)" % (yoriai.__version__, yoriai.SPEC))
            return 0
    except (ValueError, OSError, RuntimeError) as e:
        print("yoriai: %s" % e, file=sys.stderr)
        return 1
    print(__doc__.strip())
    return 2


if __name__ == "__main__":
    sys.exit(main())
