# How many tokens a text comes to for the judges

A judge has room for 4,096 tokens. A case that does not fit stops the council: no record, no ruling. So [`portable/clause_lint.mjs`](../../portable/clause_lint.mjs) works out the size of a case before anybody is asked. It is a guess, made from the characters alone, so that a browser can make it without the files of the judges. This folder is what the guess was set and checked with.

**The tokenizers.** We put the requests of six published records through four public tokenizers and compared the counts with the `prompt_tokens` that the judges' engine wrote into the records:

| judge | tokenizer | requests | recorded, less the tokens of the two messages |
|---|---|---|---|
| Qwen3 4B, Qwen3 8B | `@lenml/tokenizer-qwen3` | 268, 144 | 17 each time |
| Gemma 4 E2B | `@lenml/tokenizer-gemma3` | 268 | 14 each time |
| Gemma 4 12B | `@lenml/tokenizer-gemma3` | 144 | 18 each time |
| Ministral 3 3B, Ministral 3 8B | `@lenml/tokenizer-mistral_nemo` | 268, 144 | 5 each time |
| Phi-4 | `cl100k_base` of `js-tiktoken` | 144 | 11 each time |
| Granite 4.2 3B | `cl100k_base` of `js-tiktoken` | 268 | 30 to 40 |

The same number each time is what the chat template adds, so for seven of the eight judges these tokenizers count as the judge does, on English and Japanese. For Granite the count is off by up to ten tokens in a request.

**The languages.** The first 4,000 characters of the Universal Declaration of Human Rights, in the 528 languages of the package `udhr` that have at least 800. `counts.json` has the four counts of each. The most tokens of the four, divided by the guess of `clause_lint.mjs`, is 1.12 at most (Eastern Yiddish), and over 1 in 29 languages. The watch warns from four fifths of the room on, which is a factor of 1.25, so in none of the 528 would such a text run over in silence. Written another way, the first 1,500 characters come to 1.10 at most with every letter a capital, 1.06 with every space a wide one (U+3000), and 1.14 with every space a line feed.

The guess is too high more often than too low: the tokens are 0.56 of it in Talysh, 0.60 in Northern Azerbaijani and 0.61 in Latin. For the dotted lines of a price list it was almost three times too high before runs of one sign were counted as one. So the watch says that a text may not fit, and does not stop anybody for it.

Before this folder existed (0.16.28), the rates had been set without a tokenizer that counts as Granite does. Nine texts in eight languages were then over 1.25: Georgian 1.77, Eastern Yiddish 1.53, Kabardian 1.36, Moro 1.34, Standard Arabic 1.34, Thai 1.31 (two texts), Greek with all its accents 1.29 and Hebrew 1.28. A long case in one of them could have passed without a warning and then not fitted.

**Lists and tables.** The Declaration has next to no digits in it, and a draft of version 2 of a clause was set with it alone: a table of dates and amounts in Arabic, Hindi or Thai digits then passed and did not fit. `tables.mjs` makes 108 kinds of lists and tables at random (numbers, dates and single digits in 14 scripts, telephone numbers, amounts, names, katakana and hiragana among them, addresses, Korean words of sound, JSON, HTML, emoji and more) and counts them; `tables.json` has the counts. The most tokens of the four are 1.01 times the count of `CLAUSE2.md` (the Korean words written without a space) and 1.25 times the guess of `clause_lint.mjs` (single digits of other scripts).

It also makes five texts that nobody writes, but that one side could: kana, ideographs and Hangul syllables drawn at random, and ideographs that `cl100k_base` takes for three tokens each. They come to 0.96 to 1.20 times the count and 1.11 to 1.44 times the guess.

**The entries that cost most.** Common names cost judges little; a list can also be made of the ones that do not. `names.mjs` takes 300 names, cities, addresses, words and goods for each of some 70 places and languages from the package `@faker-js/faker` (all made up), and common names in kana, in the Cyrillic letters of Serbian, Macedonian and Ukrainian and in the Latin letters of Venda and Berber, keeps the tenth of each that costs most for the count, and writes them one after the other: 1,701 lists. The most tokens are 1.09 times the count (Chinese given names in traditional characters), over 1 in 21 lists, and 1.37 times the guess. Version 2 sets 256 tokens aside, which holds the chat template and about 6 in 100 more tokens than its count says.

What this does not show: that the count holds for every text (long runs of rare characters can cost more), or that Granite counts other languages as `cl100k_base` does. It is still a guess, and the warning says so.

```
npm i --prefix FOLDER @lenml/tokenizer-qwen3@3.7.2 @lenml/tokenizer-gemma3@3.7.2 @lenml/tokenizer-mistral_nemo@3.7.2 js-tiktoken@1.0.21 udhr@6.0.0 @faker-js/faker@9.9.0
node records/tokens-1/count.mjs --modules FOLDER
node records/tokens-1/tables.mjs --modules FOLDER
node records/tokens-1/names.mjs --modules FOLDER
```

The first ends with `TOKENS_SAME` when every number of `counts.json` comes out again, the second with `TABLES_SAME`, the third with `NAMES_SAME` (each in about a minute). The texts and the tokenizers are not in this repository; they are the packages named above, under their own licences.
