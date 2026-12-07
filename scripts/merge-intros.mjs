// Merges the intro batches in data/intros/part-*.json into data/intros.json and checks them:
// every day of the 354 present, all four languages, right script, short.

import { readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(root, 'data/intros')
const all = {}
for (const file of (await readdir(dir)).filter((f) => /^part-\d+\.json$/.test(f)).sort()) {
  Object.assign(all, JSON.parse(await readFile(join(dir, file), 'utf8')))
}
// German was added later, as data/intros/de-part-*.json: { day: text }
for (const file of (await readdir(dir)).filter((f) => /^de-part-\d+\.json$/.test(f)).sort()) {
  for (const [day, text] of Object.entries(JSON.parse(await readFile(join(dir, file), 'utf8')))) all[day].de = text
}

const problems = []
const out = {}
for (let day = 1; day <= 354; day++) {
  const intro = all[day]
  if (!intro) {
    problems.push(`day ${day}: missing`)
    continue
  }
  out[day] = {}
  for (const lang of ['en', 'tr', 'de', 'ar']) {
    const text = (intro[lang] ?? '').trim()
    out[day][lang] = text
    const words = text.split(/\s+/).length
    const arabic = (text.match(/[؀-ۿ]/g) ?? []).length / Math.max(text.replace(/\s/g, '').length, 1)
    if (!text) problems.push(`day ${day} ${lang}: empty`)
    else if (words < 4 || words > 20) problems.push(`day ${day} ${lang}: ${words} words`)
    if (lang === 'ar' ? arabic < 0.9 : arabic > 0) problems.push(`day ${day} ${lang}: wrong script`)
    if (/[—;]|\bGod\b|\bGott\b/.test(text)) problems.push(`day ${day} ${lang}: em dash, semicolon or "God"`)
  }
}
await writeFile(join(root, 'data/intros.json'), JSON.stringify(out, null, 1) + '\n')
console.log(`data/intros.json: ${Object.keys(out).length} days`)
if (problems.length) console.log(problems.join('\n'))
