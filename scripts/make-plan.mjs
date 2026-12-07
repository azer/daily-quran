// Divides the Quran into 365 daily readings and writes data/plan.json and data/structure.json.
//
// The Quran's own divisions:
//   114 surahs  chapters, very uneven (3 to 286 ayahs)
//   30 juz      equal lengths for reading it in a month; cut by length, often mid-topic
//   556 rukus   passages: each one a complete subject, always starting and ending on an ayah
//   604 pages   of the standard (Medina) mushaf
// A day here is one or more whole rukus, so a reading never starts or stops mid-subject. The
// 556 rukus are grouped into 365 consecutive days of even length (counted in Arabic letters),
// preferring days that do not run from the middle of one surah into another.
//
// The plan follows the Hijri year, which has 354 days (355 in a leap year): the 11 shortest pairs
// of neighbouring days are joined into one. Cutting 365 first and joining after keeps every other
// day's passage the same as in the solar plan the intros were first written for.
//
//   node scripts/make-plan.mjs          use the cached structure when present
//   node scripts/make-plan.mjs --force  re-download it

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const cached = join(root, '.cache/raw/meta.json')
const DAYS = 365
const HIJRI_DAYS = 354
const MIXED = 0.35 // cost of a day that joins part of a surah to another surah

let raw
if (!process.argv.includes('--force') && existsSync(cached)) raw = await readFile(cached, 'utf8')
else {
  const res = await fetch('https://api.alquran.cloud/v1/meta')
  if (!res.ok) throw new Error(`meta: HTTP ${res.status}`)
  raw = await res.text()
  await mkdir(dirname(cached), { recursive: true })
  await writeFile(cached, raw)
}
const meta = JSON.parse(raw).data
const refs = (key) => meta[key].references.map((r) => [r.surah, r.ayah])
const rukus = refs('rukus')
if (rukus.length !== 556 || meta.pages.count !== 604) throw new Error('unexpected structure data')

const arabic = JSON.parse(await readFile(join(root, 'data/ar.uthmani.json'), 'utf8')).surahs
const count = arabic.map((s) => s.ayahs.length)
const letters = (text) => text.replace(/[^ء-يٱ]/g, '').length
const before = ([s, a]) => (a > 1 ? [s, a - 1] : [s - 1, count[s - 2]])

// each ruku: where it starts and ends, and how long it is
const units = rukus.map((start, i) => {
  const end = i + 1 < rukus.length ? before(rukus[i + 1]) : [114, count[113]]
  let size = 0
  for (let s = start[0]; s <= end[0]; s++) {
    const from = s === start[0] ? start[1] : 1
    const to = s === end[0] ? end[1] : count[s - 1]
    for (let a = from; a <= to; a++) size += letters(arabic[s - 1].ayahs[a - 1])
  }
  return { start, end, size }
})

const sum = [0]
for (const u of units) sum.push(sum.at(-1) + u.size)
const mean = sum.at(-1) / DAYS

/** Cost of making one day out of units i..j-1. */
function cost(i, j) {
  const off = (sum[j] - sum[i]) / mean - 1
  const start = units[i].start
  const end = units[j - 1].end
  const mixed = start[0] !== end[0] && (start[1] !== 1 || end[1] !== count[end[0] - 1])
  return off * off + (mixed ? MIXED : 0)
}

// best[d][j]: lowest cost of covering the first j units with d days
const n = units.length
let best = new Float64Array(n + 1).fill(Infinity)
best[0] = 0
const cut = []
for (let d = 1; d <= DAYS; d++) {
  const next = new Float64Array(n + 1).fill(Infinity)
  const from = new Int32Array(n + 1)
  for (let j = d; j <= n - (DAYS - d); j++) {
    for (let i = Math.max(d - 1, j - 40); i < j; i++) {
      const c = best[i] + cost(i, j)
      if (c < next[j]) {
        next[j] = c
        from[j] = i
      }
    }
  }
  best = next
  cut.push(from)
}

const plan = []
for (let d = DAYS, j = n; d >= 1; d--) {
  const i = cut[d - 1][j]
  plan.unshift([...units[i].start, ...units[j - 1].end])
  j = i
}

const sizes = []
for (let d = DAYS, j = n; d >= 1; d--) {
  const i = cut[d - 1][j]
  sizes.unshift(sum[j] - sum[i])
  j = i
}
plan.forEach((p, d) => p.push(sizes[d]))

// join the shortest neighbouring pairs until the plan fits the Hijri year
const isMixed = (p) => p[0] !== p[2] && (p[1] !== 1 || p[3] !== count[p[2] - 1])
const sources = plan.map((_, d) => [d + 1]) // which of the 365 days each day is made of
while (plan.length > HIJRI_DAYS) {
  let at = -1
  let least = Infinity
  for (let d = 0; d + 1 < plan.length; d++) {
    const joined = [plan[d][0], plan[d][1], plan[d + 1][2], plan[d + 1][3], plan[d][4] + plan[d + 1][4]]
    const size = joined[4] + (isMixed(joined) ? mean : 0) + (sources[d].length + sources[d + 1].length > 2 ? mean : 0)
    if (size < least) {
      least = size
      at = d
    }
  }
  plan.splice(at, 2, [plan[at][0], plan[at][1], plan[at + 1][2], plan[at + 1][3], plan[at][4] + plan[at + 1][4]])
  sources.splice(at, 2, [...sources[at], ...sources[at + 1]])
}
sizes.length = 0
sizes.push(...plan.map((p) => p[4]))
await writeFile(join(root, '.cache/plan-sources.json'), JSON.stringify(sources))
const sorted = [...sizes].sort((a, b) => a - b)
console.log(`data/plan.json: ${plan.length} days from ${n} rukus`)
console.log(`  letters per day: mean ${Math.round(sum.at(-1) / plan.length)}, shortest ${sorted[0]}, median ${sorted[plan.length >> 1]}, longest ${sorted.at(-1)}`)

// one day per line: [surah, ayah, surah, ayah, letters] = first and last ayah of the reading, and its length
await writeFile(join(root, 'data/plan.json'), '[\n' + plan.map((p) => ` ${JSON.stringify(p)}`).join(',\n') + '\n]\n')
// first ayah of each mushaf page and of each juz
await writeFile(join(root, 'data/structure.json'), JSON.stringify({ pages: refs('pages'), juzs: refs('juzs') }) + '\n')
console.log('data/structure.json')
