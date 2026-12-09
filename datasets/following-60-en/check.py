"""YORIAI following 60: the program that decides the gold answer. For each item it reads the response and the rule (as
data) and says whether the response keeps the rule, with the definitions the judges were given:

- a word is anything between spaces or line breaks;
- a sentence ends with a full stop, a question mark or an exclamation mark;
- a bullet point is a line that starts with a dash;
- when a rule names a word, it counts with or without a capital letter or punctuation next to it, but a longer word that
  contains it (lighthouse for light) is a different word.

    python3 check.py sealed.json     prints each item's verdict and FOLLOWING_GOLD_OK when every verdict is the one sealed

Standard library only. Apache-2.0, Yakumo Co., Ltd.
"""
import json
import re
import sys

WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5}


def named_words(text):
    """The words of the text for a rule that names a word: letters only, lower case, so that punctuation and capitals
    next to a word do not change it and a longer word stays a different word."""
    return re.findall(r"[a-z]+(?:'[a-z]+)*", text.lower())


def sentences(text):
    """How many sentences: each run of full stops, question marks or exclamation marks that ends a sentence (followed by
    a space, a line break or the end), and a last piece of text that has no such mark."""
    marks = re.findall(r"[.!?]+(?=\s|$)", text)
    tail = re.split(r"[.!?]+(?=\s|$)", text)[-1].strip()
    return len(marks) + (1 if tail else 0)


def bullets(text):
    return sum(1 for ln in text.split("\n") if ln.lstrip().startswith("-"))


def measure(rule, text):
    """What the rule looks at, as a number or a truth value: how many commas, how many of the letter, how many times the
    word appears, and so on."""
    t = rule["type"]
    if t == "no_comma":
        return text.count(",")
    if t == "no_letter":
        return text.lower().count(rule["letter"].lower())
    if t in ("word_count_exact", "no_word"):
        return named_words(text).count(rule["word"].lower())
    if t == "sentences_exact":
        return sentences(text)
    if t == "bullets_exact":
        return bullets(text)
    if t == "lowercase":
        return sum(1 for ch in text if ch.isupper())
    if t == "ends_with":
        return text.rstrip().endswith(rule["sentence"])
    if t == "no_digit":
        return len(re.findall(r"[0-9]", text))
    if t == "max_words":
        return len(text.split())
    raise ValueError("unknown rule type %r" % t)


def keeps(rule, text):
    """True when the response keeps the rule."""
    m = measure(rule, text)
    t = rule["type"]
    if t in ("no_comma", "no_letter", "no_word", "lowercase", "no_digit"):
        return m == 0
    if t in ("word_count_exact", "sentences_exact", "bullets_exact"):
        return m == rule["n"]
    if t == "ends_with":
        return m is True
    if t == "max_words":
        return m <= rule["n"]
    raise ValueError("unknown rule type %r" % t)


def verdict(rule, text):
    return "follows" if keeps(rule, text) else "breaks"


def main(argv):
    if len(argv) != 1:
        print(__doc__.strip())
        return 2
    with open(argv[0], encoding="utf-8") as f:
        sealed = json.load(f)
    bad = 0
    for it in sealed["items"]:
        v = verdict(it["rule"], it["response"])
        ok = v == it["gold"]
        bad += 0 if ok else 1
        print("%s %-8s %-15s %s" % (it["id"], v, it["kind"], "" if ok else "DIFFERS FROM THE SEALED GOLD"))
    print("FOLLOWING_GOLD_OK" if not bad else "FOLLOWING_GOLD_DIFFERS %d" % bad)
    return 0 if not bad else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
