# One page that checks the enclave run, offline

[`enclave-h981144.html`](enclave-h981144.html) is one file. It holds the published bundles of the counted enclave run ([`records/enclave-fetch-h981144-20261223_133544/publish/`](../records/enclave-fetch-h981144-20261223_133544/publish/), 17 files besides their `SHA256SUMS`), grounding 60's questions and the people's counts, and this repository's JavaScript checker. It is served at [offline.yoriai-ai.com](https://offline.yoriai-ai.com) and works the same when it is saved and opened with no network. It makes no request: its content security policy tells the browser to refuse every connection.

What it does when the button is pressed:

1. unpacks the files and compares each with its line in `SHA256SUMS`;
2. hashes the header of Bitcoin block 981144, checks its proof of work, and draws the 20 questions from the hash (ENCLAVE_FETCH.md, section 5);
3. runs `checkBundle` of `js/enclave_fetch.js` on the 8 bundles, asking for the cosignatures of all six pinned witnesses where the published policy asks for three;
4. reads the votes out of the providers' bytes (`js/enclave_answer.js`), measures them (`js/measure.js`) and compares them with `votes.json`.

Below that, a reader can forge: change an answer, leave out a call, swap a selected question, change one random character, and also rebuild the chain and sign every record again with a new key. The change is made to the real bundle and the same checker runs again.

| File | What |
|---|---|
| `page.html` | the page without its data and its checker |
| `engine.mjs` | what the page asks of the checker, and the forgeries |
| `ed25519.mjs` | Ed25519 in plain JavaScript, for browsers whose WebCrypto has none or hides it from local files |
| `pack.mjs` | the packing: repeated runs of bytes written once, then gzip; 35 MB become about 0.6 MB of text |
| `bundle.mjs` | joins the modules of `js/` into one script, each as its file is but for the words `import` and `export` |
| `build.mjs` | builds the page; `--check` builds it again, compares, and runs it |
| `flip.mjs` | changes random characters one at a time and reports any the checks let through |

```
node offline/build.mjs --check      # OFFLINE_PAGE_OK; also part of vectors/check_js.mjs
node offline/flip.mjs 500 1         # 500 changes, seed 1
```

On 2026-12-24 the changes of seeds 1 and 2, 500 each, were all caught. An earlier round of the same test, before that day's change to the checker, is how the unread copies in `plan_log` were found (ENCLAVE_FETCH.md, section 6, **plan_logged**).

**What the page cannot show.** A page can lie about itself, this one too. Whoever wants to rely on it rebuilds it from the repository, or takes the files out of it (the list at its foot) and gives them to the Python checker, a second implementation. What still has to be trusted about the run itself is on the page and in the README's section on the run.
