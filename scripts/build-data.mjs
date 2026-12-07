// Splits data/*.json into one file per surah (public/quran/<n>.json) so the
// reader only downloads the surah being read. Runs before dev and build.

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'public/quran')

// layer key in the app -> file in data/
const LAYERS = { ar: 'ar.uthmani', tl: 'en.transliteration', en: 'en.sahih', tr: 'tr.diyanet', de: 'de.bubenheim' }

const editions = {}
for (const [key, file] of Object.entries(LAYERS)) {
  editions[key] = JSON.parse(await readFile(join(root, 'data', `${file}.json`), 'utf8')).surahs
}

await mkdir(outDir, { recursive: true })
for (let i = 0; i < 114; i++) {
  const surah = {}
  for (const key of Object.keys(LAYERS)) surah[key] = editions[key][i].ayahs
  await writeFile(join(outDir, `${i + 1}.json`), JSON.stringify(surah))
}
console.log('public/quran: 114 surahs')

// Intros to the daily readings: data/intros.json ({ day: { en, tr, de, ar } }) -> public/intros/<lang>.json
const introsDir = join(root, 'public/intros')
await mkdir(introsDir, { recursive: true })
const intros = JSON.parse(await readFile(join(root, 'data/intros.json'), 'utf8').catch(() => '{}'))
for (const lang of ['en', 'tr', 'de', 'ar']) {
  const list = Array.from({ length: 354 }, (_, i) => intros[i + 1]?.[lang] ?? '')
  await writeFile(join(introsDir, `${lang}.json`), JSON.stringify(list))
}
console.log(`public/intros: ${Object.keys(intros).length} days`)

// Local recitations: lists public/audio/<reciter id>/*.{mp3,m4a} in public/audio/index.json.
// See src/reciters.ts for how the file names are read (036.mp3, 002-255.m4a, ...).
const audioDir = join(root, 'public/audio')
await mkdir(audioDir, { recursive: true })
const audio = {}
for (const dir of await readdir(audioDir, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue
  const files = (await readdir(join(audioDir, dir.name))).filter((f) => /^\d{3}(-\d{1,3}){0,2}\.(mp3|m4a)$/.test(f)).sort()
  if (files.length) audio[dir.name] = files
}
await writeFile(join(audioDir, 'index.json'), JSON.stringify(audio))
console.log(`public/audio: ${Object.keys(audio).length} local reciters`)
