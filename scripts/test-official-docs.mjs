import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join, sep } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const docs = fileURLToPath(new URL('../docs/', import.meta.url))
const root = join(docs, 'wiki/neoforged')
const { blobs } = JSON.parse(readFileSync(new URL('./official-docs.json', import.meta.url), 'utf8'))
const pages = Object.keys(blobs).filter(path => path.endsWith('.md')).sort()
const index = readFileSync(join(docs, 'INDEX.md'), 'utf8')

test('Minecraft 1.21.1 snapshot includes all three page groups', () => {
  const groups = {
    'versioned_docs/version-1.21.1/': 63,
    'toolchain/docs/': 4,
    'user/docs/': 5,
  }
  for (const [prefix, count] of Object.entries(groups)) {
    assert.equal(pages.filter(path => path.startsWith(prefix)).length, count, prefix)
  }
  assert.equal(pages.length, 72)
})

test('docs/INDEX.md local links resolve to section headings', () => {
  const anchors = new Set()
  for (const [, title] of index.matchAll(/^#{2,6} +(.+)$/gm)) {
    const slug = title.trim().toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, '').replaceAll(' ', '-')
    assert.ok(!anchors.has(slug), 'Duplicate heading anchor: ' + slug)
    anchors.add(slug)
  }
  const links = [...index.matchAll(/\]\(#([^)\r\n]*)\)/g)]
  assert.ok(links.length, 'Missing local navigation')
  for (const [, anchor] of links) assert.ok(anchors.has(anchor), 'Broken anchor: #' + anchor)
})

test('NeoForged pages and license match upstream Git blobs', () => {
  const files = readdirSync(root, { recursive: true })
    .map(path => path.split(sep).join('/'))
    .filter(path => path === 'LICENSE' || /\.md$/i.test(path))
  assert.deepEqual(files.sort(), ['LICENSE', ...pages].sort())
  for (const path of files) {
    const bytes = readFileSync(join(root, path))
    const hash = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex')
    assert.equal(hash, blobs[path], path)
  }
})

test('docs/INDEX.md lists each NeoForged page exactly once with a summary', () => {
  const links = [...index.matchAll(/\]\(wiki\/neoforged\/([^)\r\n]+\.md)(?:[#?][^)\r\n]*)?\)/gi)]
  assert.deepEqual(links.map(match => match[1]).sort(), pages)
  for (const [link] of links) {
    const line = index.split(/\r?\n/).find(line => line.includes(link))
    assert.match(line, /^- \[(?=[^\]]*\S[^\]]*\])[^\]]+\]\(wiki\/neoforged\/[^)]+\.md\) — \S.*$/)
  }
})
