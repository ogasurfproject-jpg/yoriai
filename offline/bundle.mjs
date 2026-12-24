// SPDX-License-Identifier: Apache-2.0
// Joins ES modules into one script without a library: every module becomes a function that returns its exports, in the
// order they depend on each other. The body of each module is its file's text; only the import and export words change.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'

export function join (entry, find) {
  const done = new Map(); const out = []
  const id = (n) => 'm_' + n.replace(/\W/g, '_')
  const visit = (name) => {
    if (done.has(name)) return; done.set(name, 1)
    let src = readFileSync(find(name), 'utf8'); const names = []
    src = src.replace(/^import\s*\{([^}]*)\}\s*from\s*['"]\.\/([\w.]+)['"];?/gm, (m, list, from) => {
      visit(basename(from))
      return `const {${list.replace(/(\w+)\s+as\s+(\w+)/g, '$1: $2')}} = ${id(basename(from))};`
    })
    src = src.replace(/^export\s*\{([^}]*)\};?/gm, (m, list) => { names.push(...list.split(',').map((x) => x.trim()).filter(Boolean)); return '' })
    src = src.replace(/^export\s+(async\s+function\*?|function\*?|const|let|class)\s+(\w+)/gm, (m, kw, n) => { names.push(n); return `${kw} ${n}` })
    if (/^\s*(import|export)\b/m.test(src.replace(/\/\/.*$/gm, ''))) throw new Error(name + ': an import or export this does not read')
    out.push(`// ---- ${name}\nconst ${id(name)} = (() => {\n${src}\nreturn { ${[...new Set(names)].join(', ')} }\n})();`)
  }
  visit(entry)
  return { code: out.join('\n'), entry: id(entry), modules: [...done.keys()] }
}
