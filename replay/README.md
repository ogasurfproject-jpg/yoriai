# A page that asks again

Pick one of the signed answers of [`records/attested-judge-3/`](../records/attested-judge-3/), press the button, and the same model gets the same request
inside the reader's own browser, on the reader's own processor. The page then compares the text, the tokens and the SHA-256 of the
bits of every logit with what the enclave signed.

The page is at [replay.yoriai-ai.com](https://replay.yoriai-ai.com): the files that `build.mjs` copies out of this repository, and no code on the
server.

What it does, in this order, and stops at the first thing that is not so:

1. checks the bundle with `js/attested_judge.js`, the same checker as on the command line, and hashes every byte it shows against the
   signed record;
2. fetches the model's file from the address the record names, its maker's page on Hugging Face, and hashes all of it. The file is
   kept in the browser's private storage for this site until the reader deletes it, and hashed again before every use;
3. fetches the module the record names (`portable/modules/`) and compares its SHA-256;
4. asks the recorded request, byte for byte, and compares.

The questions and the answers do not leave the page. The host of the page and Hugging Face see that somebody fetched the files, as with
any download.

| File | What |
|---|---|
| `page.html` | the page, in English and Japanese |
| `worker.mjs` | the work, off the page's thread |
| `sha256.mjs` | SHA-256 of a file that arrives in pieces |
| `_headers` | the headers the host has to send: shared memory needs two of them, and the policy names the only places the page may talk to |
| `build.mjs` | copies the page, the checker, the modules and the bundles into one folder: `node replay/build.mjs OUT` |
| `serve.mjs` | serves that folder on this computer |
| `drive.mjs` | opens the page, from here or from its public address, in Chrome, Edge, Firefox or Safari, presses the button and writes down what the page said |
| `test.mjs` | the hash against Node.js's, and the built folder against the repository |

It needs a computer with about 4 GB of free memory and a browser with threads in WebAssembly. Gemma 4 E2B also needs 64-bit WebAssembly. While
it answers, the text of that one model does not grow on the screen: the glue of the 64-bit module cannot hand over a string there, so it
appears at the end.

A page can lie about itself. Whoever wants to rely on the result uses `node portable/replay.mjs`, or builds this folder from the repository and serves
it from their own computer:

```
node replay/build.mjs /tmp/replay && node replay/serve.mjs /tmp/replay
```
