// Downloads the five Quran editions from api.alquran.cloud and writes
// normalized JSON into data/. Raw responses are cached in .cache/raw.
//
//   node scripts/fetch-data.mjs          use cache when present
//   node scripts/fetch-data.mjs --force  re-download everything

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const cacheDir = join(root, '.cache/raw')
const dataDir = join(root, 'data')
const force = process.argv.includes('--force')

const EDITIONS = [
  { id: 'quran-uthmani', file: 'ar.uthmani', language: 'ar', direction: 'rtl', type: 'original', name: 'Uthmani script (Tanzil)' },
  { id: 'en.transliteration', file: 'en.transliteration', language: 'en', direction: 'ltr', type: 'transliteration', name: 'English transliteration' },
  { id: 'en.sahih', file: 'en.sahih', language: 'en', direction: 'ltr', type: 'translation', name: 'Saheeh International' },
  { id: 'tr.diyanet', file: 'tr.diyanet', language: 'tr', direction: 'ltr', type: 'translation', name: 'Diyanet İşleri' },
  { id: 'de.bubenheim', file: 'de.bubenheim', language: 'de', direction: 'ltr', type: 'translation', name: 'Bubenheim & Elyas' },
]

const TURKISH_NAMES = [
  'Fatiha', 'Bakara', 'Âl-i İmran', 'Nisa', 'Maide', "En'am", "A'raf", 'Enfal', 'Tevbe', 'Yunus',
  'Hud', 'Yusuf', "Ra'd", 'İbrahim', 'Hicr', 'Nahl', 'İsra', 'Kehf', 'Meryem', 'Taha',
  'Enbiya', 'Hac', "Mü'minun", 'Nur', 'Furkan', 'Şuara', 'Neml', 'Kasas', 'Ankebut', 'Rum',
  'Lokman', 'Secde', 'Ahzab', "Sebe'", 'Fatır', 'Yasin', 'Saffat', 'Sad', 'Zümer', "Mü'min",
  'Fussilet', 'Şura', 'Zuhruf', 'Duhan', 'Casiye', 'Ahkaf', 'Muhammed', 'Fetih', 'Hucurat', 'Kaf',
  'Zariyat', 'Tur', 'Necm', 'Kamer', 'Rahman', 'Vakıa', 'Hadid', 'Mücadele', 'Haşr', 'Mümtehine',
  'Saff', 'Cuma', 'Münafikun', 'Teğabün', 'Talak', 'Tahrim', 'Mülk', 'Kalem', 'Hakka', 'Mearic',
  'Nuh', 'Cin', 'Müzzemmil', 'Müddessir', 'Kıyame', 'İnsan', 'Mürselat', "Nebe'", 'Naziat', 'Abese',
  'Tekvir', 'İnfitar', 'Mutaffifin', 'İnşikak', 'Büruc', 'Tarık', "A'la", 'Ğaşiye', 'Fecr', 'Beled',
  'Şems', 'Leyl', 'Duha', 'İnşirah', 'Tin', 'Alak', 'Kadir', 'Beyyine', 'Zilzal', 'Adiyat',
  'Karia', 'Tekasür', 'Asr', 'Hümeze', 'Fil', 'Kureyş', 'Maun', 'Kevser', 'Kafirun', 'Nasr',
  'Tebbet', 'İhlas', 'Felak', 'Nas',
]

// What each surah's name means, in German.
const GERMAN_MEANINGS = [
  'Die Eröffnende', 'Die Kuh', 'Die Sippe Imrans', 'Die Frauen', 'Der Tisch', 'Das Vieh', 'Die Höhen', 'Die Beute', 'Die Reue', 'Yunus',
  'Hud', 'Yusuf', 'Der Donner', 'Ibrahim', 'Al-Hidschr', 'Die Bienen', 'Die Nachtreise', 'Die Höhle', 'Maryam', 'Ta-Ha',
  'Die Propheten', 'Die Pilgerfahrt', 'Die Gläubigen', 'Das Licht', 'Die Unterscheidung', 'Die Dichter', 'Die Ameisen', 'Die Geschichten', 'Die Spinne', 'Die Römer',
  'Luqman', 'Die Niederwerfung', 'Die Gruppierungen', 'Saba', 'Der Erschaffer', 'Ya-Sin', 'Die sich Reihenden', 'Sad', 'Die Scharen', 'Der Vergebende',
  'Ausführlich dargelegt', 'Die Beratung', 'Der Goldschmuck', 'Der Rauch', 'Die Kniende', 'Die Sanddünen', 'Muhammad', 'Der Sieg', 'Die Gemächer', 'Qaf',
  'Die Zerstreuenden', 'Der Berg', 'Der Stern', 'Der Mond', 'Der Allerbarmer', 'Das Ereignis', 'Das Eisen', 'Die Streitende', 'Die Versammlung', 'Die Geprüfte',
  'Die Reihe', 'Der Freitag', 'Die Heuchler', 'Die Übervorteilung', 'Die Scheidung', 'Das Verbot', 'Die Herrschaft', 'Das Schreibrohr', 'Die fällig Werdende', 'Die Aufstiegswege',
  'Nuh', 'Die Dschinn', 'Der Eingehüllte', 'Der Zugedeckte', 'Die Auferstehung', 'Der Mensch', 'Die Entsandten', 'Die Kunde', 'Die Entreißenden', 'Er blickte finster',
  'Das Umschlingen', 'Das Zerbrechen', 'Die das Maß Kürzenden', 'Das Zerspalten', 'Die Türme', 'Der Pochende', 'Der Höchste', 'Die Überdeckende', 'Die Morgendämmerung', 'Die Stadt',
  'Die Sonne', 'Die Nacht', 'Die Morgenhelle', 'Das Weiten', 'Die Feige', 'Das Anhaftende', 'Die Bestimmung', 'Der klare Beweis', 'Das Beben', 'Die Rennenden',
  'Das Verhängnis', 'Die Vermehrung', 'Das Zeitalter', 'Der Stichler', 'Der Elefant', 'Die Quraisch', 'Die Hilfeleistung', 'Die Fülle', 'Die Ungläubigen', 'Die Hilfe',
  'Die Palmfasern', 'Die Aufrichtigkeit', 'Das Morgengrauen', 'Die Menschen',
]

async function loadRaw(id) {
  const cached = join(cacheDir, `${id}.json`)
  if (!force && existsSync(cached)) return JSON.parse(await readFile(cached, 'utf8'))
  const url = `https://api.alquran.cloud/v1/quran/${id}`
  console.log(`downloading ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  const text = await res.text()
  await mkdir(cacheDir, { recursive: true })
  await writeFile(cached, text)
  return JSON.parse(text)
}

// The source prepends the basmala to the first ayah of every surah except
// Al-Fatiha (where it is ayah 1) and At-Tawba (which has none). It is not part
// of those ayahs, so drop it; the reader renders it as a surah heading.
function cleanArabic(text, surah, ayah) {
  text = text.replace(/﻿/g, '').trim()
  if (ayah === 1 && surah !== 1 && surah !== 9) {
    const words = text.split(' ')
    // compare without vowel marks: surahs 95 and 97 spell it with a shadda
    if (words[0].replace(/[ً-ْ]/g, '') !== 'بسم') throw new Error(`surah ${surah}: expected basmala, got "${words[0]}"`)
    text = words.slice(4).join(' ')
  }
  return text
}

await mkdir(dataDir, { recursive: true })
let meta

for (const edition of EDITIONS) {
  const raw = await loadRaw(edition.id)
  const surahs = raw.data.surahs
  const total = surahs.reduce((n, s) => n + s.ayahs.length, 0)
  if (surahs.length !== 114 || total !== 6236) {
    throw new Error(`${edition.id}: expected 114 surahs / 6236 ayahs, got ${surahs.length} / ${total}`)
  }

  const out = {
    edition: {
      id: edition.file,
      name: edition.name,
      language: edition.language,
      direction: edition.direction,
      type: edition.type,
      source: `https://api.alquran.cloud/v1/quran/${edition.id}`,
    },
    surahs: surahs.map((s) => ({
      number: s.number,
      ayahs: s.ayahs.map((a) =>
        edition.language === 'ar' ? cleanArabic(a.text, s.number, a.numberInSurah) : a.text.trim(),
      ),
    })),
  }
  if (out.surahs.some((s) => s.ayahs.some((t) => !t))) throw new Error(`${edition.id}: empty ayah`)
  await writeFile(join(dataDir, `${edition.file}.json`), JSON.stringify(out, null, 1) + '\n')
  console.log(`data/${edition.file}.json`)

  meta ??= surahs.map((s, i) => ({
    number: s.number,
    nameAr: s.name,
    nameEn: s.englishName,
    nameTr: TURKISH_NAMES[i],
    meaningEn: s.englishNameTranslation,
    meaningDe: GERMAN_MEANINGS[i],
    revelation: s.revelationType,
    ayahCount: s.ayahs.length,
  }))
}

await writeFile(join(dataDir, 'surahs.json'), JSON.stringify(meta, null, 1) + '\n')
console.log('data/surahs.json')
