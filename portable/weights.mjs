// A file of open weights: downloaded from its publisher when it is not there, and used only when its size and SHA-256 are
// the pinned ones.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, renameSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';

export async function hashOf(path) {
  const h = createHash('sha256');
  for await (const c of createReadStream(path, { highWaterMark: 1 << 22 })) h.update(c);
  return h.digest('hex');
}

// m: {url, size, sha256}
export async function weights(m, path, say = console.log) {
  for (let k = 1; !existsSync(path); k++) {
    try {
      const r = await fetch(m.url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const f = await open(path + '.part', 'w');
      let n = 0;
      try { for await (const c of r.body) { await f.write(c); n += c.length; } } finally { await f.close(); }
      if (n !== m.size) throw new Error(`${n} bytes, the pinned file has ${m.size}`);
      renameSync(path + '.part', path);
    } catch (e) {
      say(`download ${k}: ${e.message}`);
      if (k === 5) throw e;
      await new Promise((d) => setTimeout(d, 10000 * k));
    }
  }
  const size = statSync(path).size, got = size === m.size ? await hashOf(path) : 'not read';
  if (got !== m.sha256) throw new Error(`${path} is not the pinned file: ${size} bytes, SHA-256 ${got}; pinned ${m.size} bytes, ${m.sha256}`);
  return path;
}
