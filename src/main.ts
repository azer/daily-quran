import '@fontsource/amiri-quran/arabic-400.css'
import '@fontsource/scheherazade-new/arabic-400.css'
import '@fontsource-variable/literata/wght.css'
import '@fontsource-variable/literata/wght-italic.css'
import '@fontsource-variable/eb-garamond/wght.css'
import '@fontsource-variable/eb-garamond/wght-italic.css'
import '@fontsource-variable/source-sans-3/wght.css'
import '@fontsource-variable/source-sans-3/wght-italic.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght-italic.css'
import './style.css'
import surahs from '../data/surahs.json'
import plan from '../data/plan.json'
import structure from '../data/structure.json'
import { STRINGS, type Lang } from './strings'
import { loadReciters, trackFor, type Reciter } from './reciters'

type Layer = 'ar' | 'tl' | 'en' | 'tr' | 'de'
type SurahText = Record<Layer, string[]>
type Theme = 'paper' | 'white' | 'dark'

/** Where the reader is: `off` counts pages past the one the ayah starts on. */
interface Position {
  surah: number
  ayah: number // 1-based; 0 = the surah heading
  off: number
}

const LAYERS: Layer[] = ['ar', 'tl', 'tr', 'de', 'en'] // reading order: Turkish before English
// `scale` evens out faces that look small or large at the same point size
const FONTS = {
  literata: { name: 'Literata', css: "'Literata Variable', Georgia, serif", scale: 1 },
  garamond: { name: 'Garamond', css: "'EB Garamond Variable', Garamond, serif", scale: 1.14 },
  sans: { name: 'Source Sans', css: "'Source Sans 3 Variable', system-ui, sans-serif", scale: 1.04 },
  atkinson: { name: 'Atkinson', css: "'Atkinson Hyperlegible Next Variable', system-ui, sans-serif", scale: 1 },
}
const AR_FONTS = {
  amiri: { name: 'Amiri', css: "'Amiri Quran', 'Geeza Pro', serif", scale: 1 },
  scheherazade: { name: 'Scheherazade', css: "'Scheherazade New', 'Geeza Pro', serif", scale: 1.08 },
}
const SIZES = [14, 15, 16, 17, 18, 19, 20, 22, 24, 26, 29, 32] // px
const AR_SCALES = [1.15, 1.3, 1.45, 1.6, 1.8, 2.05, 2.35] // relative to the translation text
const SPACINGS = [0.9, 1, 1.15]
const THEME_BG: Record<Theme, string> = { paper: '#e9e7df', white: '#ffffff', dark: '#0c0c0c' }
const GAP = 48 // px between pages; keep in sync with .flow column-gap
const TOTAL_AYAHS = surahs.reduce((n, s) => n + s.ayahCount, 0)
const AYAHS_BEFORE = surahs.map((_, i) => surahs.slice(0, i).reduce((n, s) => n + s.ayahCount, 0))
const BASMALA: Record<Layer, string> = {
  ar: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ',
  tl: 'Bismillaahir Rahmaanir Raheem',
  en: 'In the name of Allah, the Entirely Merciful, the Especially Merciful.',
  tr: "Rahman ve Rahim olan Allah'ın adıyla",
  de: 'Im Namen Allahs, des Allerbarmers, des Barmherzigen.',
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const root = document.documentElement
const viewport = $('viewport')
const flow = $('flow')
const veil = $('veil')
const toc = $('toc')
const panel = $('panel')
const selbar = $('selbar')
const hint = $('hint')
const btnPrev = $<HTMLButtonElement>('btn-prev')
const btnNext = $<HTMLButtonElement>('btn-next')

// ---------- persisted state ----------

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`kuran-oku:${key}`)
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback
  } catch {
    return fallback
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(`kuran-oku:${key}`, JSON.stringify(value))
  } catch {
    // private mode or full storage: the reader still works, it just forgets
  }
}

// The interface language the browser suggests.
const native = ((['tr', 'de'] as Lang[]).find((l) => navigator.language.toLowerCase().startsWith(l)) ?? 'en') as Lang
// What the reset button restores: how the page looks, not what it shows.
const defaultLook = () => ({
  font: 'literata' as keyof typeof FONTS,
  arFont: 'amiri' as keyof typeof AR_FONTS,
  size: 5,
  arSize: 3,
  spacing: 1,
  theme: (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'paper') as Theme,
})
const prefs = load('prefs', {
  lang: native,
  layers: { ar: true, tl: true, en: native === 'en', tr: native === 'tr', de: native === 'de' } as Record<Layer, boolean>,
  reciter: 'bunyamin-topcuoglu',
  welcomed: false, // the first-visit language choice has been made
  ...defaultLook(),
})

prefs.layers.de ??= false // settings saved before German existed
const t = () => STRINGS[prefs.lang]
const surahName = (n: number) => (prefs.lang === 'tr' ? surahs[n - 1].nameTr : surahs[n - 1].nameEn)
// What the surah's name means, where the interface language has it.
const surahMeaning = (n: number) => (prefs.lang === 'en' ? surahs[n - 1].meaningEn : prefs.lang === 'de' ? surahs[n - 1].meaningDe : '')
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const arabicDigits = (n: number) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d])

// ---------- the book ----------

let pos: Position = { surah: 1, ayah: 0, off: 0 }
const texts = new Map<number, SurahText>()
let ready = false
// 0 while reading a surah; otherwise the day of the year-long plan being shown (see scripts/make-plan.mjs)
let day = 0
// the ayahs in the flow, in order: [surah, ayah]. In a day's reading `pos.ayah` indexes this list.
let items: [number, number][] = []
let page = 0
let pageCount = 1
let step = 1 // distance between the left edges of two consecutive pages
let ayahPages: number[] = [] // page each ayah starts on
let openToken = 0
const cache = new Map<number, Promise<SurahText>>()

// Intros to the daily readings, one file per language, loaded when first needed.
type IntroLang = Lang | 'ar'
const intros = new Map<IntroLang, string[] | Promise<void>>()

/** The intro for a day, or '' while it loads (the page is redrawn when it arrives) or if there is none. */
function introFor(n: number, lang: IntroLang): string {
  const have = intros.get(lang)
  if (Array.isArray(have)) return have[n - 1] ?? ''
  if (!have) {
    const loading = fetch(`${import.meta.env.BASE_URL}intros/${lang}.json`)
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => [])
      .then((list: string[]) => {
        intros.set(lang, list)
        if (day && list.length) {
          render()
          layout()
        }
      })
    intros.set(lang, loading)
  }
  return ''
}

function fetchSurah(n: number): Promise<SurahText> {
  let p = cache.get(n)
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}quran/${n}.json`).then((r) => {
      if (!r.ok) throw new Error(`surah ${n}: HTTP ${r.status}`)
      return r.json()
    })
    p.catch(() => cache.delete(n))
    cache.set(n, p)
  }
  return p
}

// ---------- bookmarks ----------
// A bookmark is an ayah. The ribbon in the top bar is lit on the page that ayah starts on.

const RIBBON = '<svg viewBox="0 0 24 24"><path d="M7 3.5h10v17l-5-4.2-5 4.2z"/></svg>'
let bookmarks: { surah: number; ayah: number }[] = load('bookmarks', { list: [] as { surah: number; ayah: number }[] }).list

/** Bookmarks on the page being shown. On a page where no ayah starts, the next ayah counts. */
function bookmarksHere() {
  const next = items[Math.max(ayahPages.indexOf(page), ayahPages.findLastIndex((start) => start < page), 0)]
  return bookmarks.filter((b) => {
    const i = items.findIndex(([s, a]) => s === b.surah && a === b.ayah)
    return i >= 0 && (ayahPages[i] === page || (!ayahPages.includes(page) && next && items[i] === next))
  })
}

function renderBookmark() {
  const on = bookmarksHere().length > 0
  const button = $('btn-mark')
  button.innerHTML = RIBBON
  button.setAttribute('aria-pressed', String(on))
  button.ariaLabel = on ? t().unbookmark : t().bookmark
}

function toggleBookmark() {
  const here = bookmarksHere()
  if (here.length) bookmarks = bookmarks.filter((b) => !here.includes(b))
  else {
    // the first ayah that starts on this page, or else the one running over onto it
    let i = ayahPages.indexOf(page)
    if (i < 0) i = Math.max(ayahPages.findLastIndex((start) => start < page), 0)
    const [surah, ayah] = items[i]
    bookmarks.push({ surah, ayah })
    bookmarks.sort((a, b) => a.surah - b.surah || a.ayah - b.ayah)
  }
  save('bookmarks', { list: bookmarks })
  renderBookmark()
}

// ---------- the Hijri year ----------
// The plan has one reading per day of the Hijri year, starting on 1 Muharram. Dates come from the
// browser's Umm al-Qura calendar, which can be a day off from a local calendar.

const hijriNumbers = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' })
function hijri(date: Date) {
  const part = Object.fromEntries(hijriNumbers.formatToParts(date).map((p) => [p.type, Number(p.value)]))
  return { day: part.day, month: part.month, year: part.year }
}
const addDays = (date: Date, n: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n)

interface HijriDay {
  date: Date
  month: number // 1 = Muharram
  day: number
  year: number
}
let hijriYearCache: HijriDay[] = []

/** Every day of the Hijri year that a date falls in, from 1 Muharram. */
function hijriYear(date: Date): HijriDay[] {
  const { year } = hijri(date)
  if (hijriYearCache[0]?.year === year) return hijriYearCache
  let first = addDays(date, 0)
  // back to the 1st of the month, then to the end of the month before, until 1 Muharram
  for (let h = hijri(first); h.month > 1 || h.day > 1; h = hijri(first)) first = addDays(first, h.day > 1 ? 1 - h.day : -1)
  const days: HijriDay[] = []
  for (let d = first, h = hijri(d); h.year === year; d = addDays(d, 1), h = hijri(d)) days.push({ date: d, ...h })
  return (hijriYearCache = days)
}

/** The day of the plan for a date: the day of the Hijri year. The 355th day of a leap year repeats the last reading. */
function dayOf(date: Date) {
  const first = hijriYear(date)[0].date
  const n = Math.round((addDays(date, 0).getTime() - first.getTime()) / 864e5) + 1
  return Math.min(n, plan.length)
}

/** How many of the listed starting points (mushaf pages, juz) lie at or before an ayah. */
const countUpTo = (starts: number[][], surah: number, ayah: number) =>
  starts.filter(([s, a]) => s < surah || (s === surah && a <= ayah)).length

function render() {
  if (!ready) return
  const on = LAYERS.filter((l) => prefs.layers[l])
  const numbered = on.find((l) => l !== 'ar') // Arabic carries its own end-of-ayah mark

  const paragraph = (layer: Layer, body: string, n?: number) => {
    if (layer === 'ar') {
      const mark = n ? ` ۝${arabicDigits(n)}` : ''
      return `<p class="ar" lang="ar" dir="rtl">${esc(body)}${mark}</p>`
    }
    const num = n && layer === numbered ? `<span class="n">${n}</span>` : ''
    const cls = layer === 'tl' ? 'tl' : 'tx'
    return `<p class="${cls}" lang="${layer === 'tl' ? 'en' : layer}">${num}${esc(body)}</p>`
  }

  const head = (surah: number, cls = '') => {
    const meta = surahs[surah - 1]
    // Al-Fatiha has the basmala as its first ayah; At-Tawba has none.
    const basmala = surah === 1 || surah === 9 ? '' : paragraph(on[0], BASMALA[on[0]]).replace('class="', 'class="basmala ')
    const sub = [surahMeaning(surah), `${meta.ayahCount} ${t().ayahs}`].filter(Boolean)
    return `<header class="surah-head ${cls}">
      <p class="title-ar" lang="ar" dir="rtl">${meta.nameAr}</p>
      <h1>${esc(surahName(surah))}</h1>
      <p class="sub">${esc(sub.join(' · '))}</p>
      ${basmala}
    </header>`
  }

  items = []
  const ayah = (surah: number, n: number, cls = '') => {
    items.push([surah, n])
    const text = texts.get(surah)!
    return `<div class="ayah ${cls}" data-s="${surah}" data-n="${n}">${on.map((l) => paragraph(l, text[l][n - 1], n)).join('')}</div>`
  }

  if (!day) {
    flow.innerHTML = head(pos.surah) + texts.get(pos.surah)!.ar.map((_, i) => ayah(pos.surah, i + 1)).join('')
    $('bar-title').textContent = `${pos.surah}. ${surahName(pos.surah)}`
    return
  }

  // A day's reading: where it starts and ends (to find it in a printed mushaf), then the passage itself, tinted.
  const [s1, a1, s2, a2] = plan[day - 1]
  const now = new Date()
  const isToday = day === dayOf(now)
  const year = hijriYear(now)
  const date = isToday ? now : year[day - 1].date
  const h = hijri(date)
  const monthName = (month: number) =>
    new Intl.DateTimeFormat(`${prefs.lang}-u-ca-islamic-umalqura`, { month: 'long' }).format(year.find((d) => d.month === month)!.date)
  const solar = new Intl.DateTimeFormat(prefs.lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date)
  const place = (label: string, surah: number, n: number, go: number) =>
    `<button data-go="${go}"><span class="label">${label}</span><span><b>${esc(surahName(surah))} ${surah}:${n}</b><small>${t().mushafPage(
      countUpTo(structure.pages, surah, n),
      countUpTo(structure.juzs, surah, n),
    )}</small></span></button>`

  // One bar per day, as tall as the reading is long; days are grouped by Hijri month.
  const longest = Math.max(...plan.map((p) => p[4]))
  const today = dayOf(now)
  const bars = (month: number) =>
    year
      .map((d, i) => ({ month: d.month, n: Math.min(i + 1, plan.length) }))
      .filter((d) => d.month === month)
      .map(({ n }) => {
        const cls = n === day ? 'on' : n < today ? 'past' : ''
        return `<a href="#/day/${n}" class="${cls}" style="height:${Math.round((plan[n - 1][4] / longest) * 100)}%" aria-label="${t().day(n)}"></a>`
      })
      .join('')
  // an Arabic intro for readers who show the Arabic text alone
  const introLang: IntroLang = on.length === 1 && on[0] === 'ar' ? 'ar' : prefs.lang
  const intro = introFor(day, introLang)

  let body = ''
  for (let surah = s1; surah <= s2; surah++) {
    const from = surah === s1 ? a1 : 1
    const to = surah === s2 ? a2 : surahs[surah - 1].ayahCount
    body += from === 1 ? head(surah) : `<p class="part">${esc(surahName(surah))} · ${from}–${to}</p>`
    for (let n = from; n <= to; n++) body += ayah(surah, n)
  }
  const other = (d: number, label: string) => (d >= 1 && d <= plan.length ? `<a href="#/day/${d}">${label}</a>` : '<span></span>')

  flow.innerHTML =
    `<header class="day-head">
      <p class="sub">${t().today} · ${t().dayOf(day, plan.length)}</p>
      <h1>${h.day} ${esc(monthName(h.month))} ${h.year}</h1>
      <p class="solar">${esc(solar)}</p>
      <h2 class="reading-title">${isToday ? t().todaysReading : t().readingOf(day)}</h2>
      <div class="span">${place(t().starts, s1, a1, 1)}${place(t().ends, s2, a2, items.length)}</div>
      <div class="actions">
        <button class="cta ghost" data-listen>${ICON.play}${t().listen}</button>
        <button class="cta" data-go="1">${t().start}</button>
      </div>
      ${intro ? `<section class="intro"${introLang === 'ar' ? ' lang="ar" dir="rtl"' : ''}><h2>${t().intro}</h2><p>${esc(intro)}</p></section>` : ''}
    </header>` +
    body +
    `<footer class="day-foot">
      <p>${t().dayDone}</p>
      <nav>${other(day - 1, `‹ ${t().day(day - 1)}`)}${other(day + 1, `${t().day(day + 1)} ›`)}</nav>
    </footer>
    <section class="year">
      <p class="sub">${t().lengths}</p>
      ${Array.from({ length: 12 }, (_, m) => `<div><span>${esc(monthName(m + 1))}</span><div class="bars">${bars(m + 1)}</div></div>`).join('')}
    </section>`
  $('bar-title').textContent = `${t().today}: ${t().day(day)}`
}

/** Measure the paginated flow, then show the page holding the current position. */
function layout() {
  if (!ready) return
  flow.style.transform = 'none'
  step = viewport.getBoundingClientRect().width + GAP
  pageCount = Math.max(1, Math.round((flow.scrollWidth + GAP) / step))
  const origin = flow.getBoundingClientRect().left
  ayahPages = Array.from(flow.querySelectorAll('.ayah'), (el) =>
    Math.round((el.getBoundingClientRect().left - origin) / step),
  )
  const start = pos.ayah ? (ayahPages[pos.ayah - 1] ?? 0) : 0
  showPage(start + pos.off, false)
}

function showPage(p: number, turned = true) {
  page = Math.min(Math.max(p, 0), pageCount - 1)
  flow.style.transform = `translate3d(${-page * step}px,0,0)`
  flow.classList.remove('ink')
  if (turned) {
    void flow.offsetWidth // restart the animation
    flow.classList.add('ink')
    hideHint()
  }

  // Remember the first ayah that starts on this page, or else the one running over onto it.
  let i = ayahPages.indexOf(page)
  if (i < 0) i = ayahPages.findLastIndex((start) => start < page)
  const [surah, ayah] = items[Math.max(i, 0)]
  pos = { surah, ayah: i + 1, off: i < 0 ? page : page - ayahPages[i] }
  if (day) {
    // today's reading is the start page, so it has the bare address
    history.replaceState(null, '', day === dayOf(new Date()) ? '#/' : `#/day/${day}`)
  } else {
    save('position', pos)
    history.replaceState(null, '', pos.ayah ? `#/${pos.surah}/${pos.ayah}` : `#/${pos.surah}`)
  }

  const read = AYAHS_BEFORE[surah - 1] + ayah - 1
  $('loc').textContent = `${surah}:${ayah} · ${t().page(page + 1, pageCount)}`
  $('pct').textContent = day ? `${day}/${plan.length}` : `${Math.floor((read / TOTAL_AYAHS) * 100)}%`
  // a day's reading stops at its own first and last page
  btnPrev.disabled = (day > 0 || surah === 1) && page === 0
  btnNext.disabled = (day > 0 || surah === 114) && page === pageCount - 1
  renderBookmark()
  renderAudio()
}

async function openSurah(target: Position | { surah: number; atEnd: true }) {
  const token = ++openToken
  const loaded = await fetchSurah(target.surah)
  if (token !== openToken) return
  texts.set(target.surah, loaded)
  day = 0
  pos = 'atEnd' in target ? { surah: target.surah, ayah: 0, off: Number.MAX_SAFE_INTEGER } : target
  show()
  // warm the neighbours so crossing a surah boundary is instant
  if (pos.surah < 114) fetchSurah(pos.surah + 1)
  if (pos.surah > 1) fetchSurah(pos.surah - 1)
}

/** Draw what was just opened. */
function show() {
  ready = true
  closeMenus()
  getSelection()?.removeAllRanges()
  render()
  layout()
  flow.classList.add('ink')
}

async function openDay(n: number) {
  const token = ++openToken
  const [first, , last] = plan[n - 1]
  const numbers = Array.from({ length: last - first + 1 }, (_, i) => first + i)
  const loaded = await Promise.all(numbers.map(fetchSurah))
  if (token !== openToken) return
  numbers.forEach((surah, i) => texts.set(surah, loaded[i]))
  day = n
  pos = { surah: first, ayah: 0, off: 0 }
  show()
}

function turn(dir: 1 | -1) {
  const to = page + dir
  if (to >= 0 && to < pageCount) showPage(to)
  else if (day) return
  else if (dir > 0 && pos.surah < 114) openSurah({ surah: pos.surah + 1, ayah: 0, off: 0 })
  else if (dir < 0 && pos.surah > 1) openSurah({ surah: pos.surah - 1, atEnd: true })
}

// #/ is today's reading, #/day/341 another day's, #/2/255 a place in a surah
function route() {
  const other = Number(location.hash.match(/^#\/day\/(\d+)$/)?.[1])
  if (other >= 1 && other <= plan.length) return openDay(other)
  const saved = load<Position | null>('position', null)
  const [, s, a] = location.hash.match(/^#\/(\d+)(?:\/(\d+))?/) ?? []
  const surah = Number(s)
  if (!(surah >= 1 && surah <= 114)) return openDay(dayOf(new Date()))
  const ayah = Math.min(Number(a) || 0, surahs[surah - 1].ayahCount)
  // the URL has no page offset; reuse the saved one when it points at the same ayah
  const off = saved && saved.surah === surah && saved.ayah === ayah ? saved.off : 0
  return openSurah({ surah, ayah, off })
}

// ---------- contents ----------

function renderToc() {
  const today = dayOf(new Date())
  const [s1, a1, s2, a2] = plan[today - 1]
  const span = `${surahName(s1)} ${s1}:${a1} – ${s2 === s1 ? '' : `${surahName(s2)} ${s2}:`}${a2}`
  const saved = load<Position | null>('position', null)
  const entry = (href: string, title: string, sub: string, mark = '›') =>
    `<li><a href="${href}"><span class="num">${mark}</span><span class="name">${esc(title)}<small>${esc(sub)}</small></span></a></li>`
  toc.innerHTML =
    `<header><b>${t().contents}</b><button aria-label="${t().close}">✕</button></header><ol>` +
    entry('#/', t().today, `${t().dayOf(today, plan.length)} · ${span}`) +
    (saved ? entry(`#/${saved.surah}/${saved.ayah}`, t().continueReading, `${surahName(saved.surah)} ${saved.surah}:${Math.max(saved.ayah, 1)}`) : '') +
    bookmarks
      .map((b) =>
        entry(
          `#/${b.surah}/${b.ayah}`,
          `${surahName(b.surah)} ${b.surah}:${b.ayah}`,
          `${t().bookmarked} · ${t().mushafPage(countUpTo(structure.pages, b.surah, b.ayah), countUpTo(structure.juzs, b.surah, b.ayah))}`,
          RIBBON,
        ),
      )
      .join('') +
    surahs
      .map((s) => {
        const sub = [surahMeaning(s.number), `${s.ayahCount} ${t().ayahs}`].filter(Boolean)
        return `<li><a href="#/${s.number}">
          <span class="num">${s.number}</span>
          <span class="name">${esc(surahName(s.number))}<small>${esc(sub.join(' · '))}</small></span>
          <span class="ar-name" lang="ar" dir="rtl">${s.nameAr}</span>
        </a></li>`
      })
      .join('') +
    '</ol>'
}

function closeMenus() {
  veil.hidden = toc.hidden = panel.hidden = true
}

function openToc() {
  closeMenus()
  renderToc() // today's reading and the saved place change while the app is open
  veil.hidden = toc.hidden = false
  veil.classList.add('dim')
  const current = toc.querySelector(day ? 'a[href="#/"]' : `a[href="#/${pos.surah}"]`)!
  current.setAttribute('aria-current', 'page')
  current.scrollIntoView({ block: 'center' })
}

// ---------- text settings ----------

let tab = 'font'

function renderPanel() {
  const s = t()
  const cards = (k: string, cls: string, items: [string | number, string][]) =>
    `<div class="cards ${cls}">${items.map(([v, html]) => `<button data-k="${k}" data-v="${v}">${html}</button>`).join('')}</div>`
  const faces = (k: string, fonts: Record<string, { name: string; css: string }>, sample: string) =>
    cards(
      k,
      'faces',
      Object.entries(fonts).map(([id, f]) => [id, `<b style="font-family:${f.css}">${sample}</b><small>${f.name}</small>`]),
    )
  // no dimming veil and live updates: the page behind is the preview
  const slider = (k: string, max: number, glyph: string, family: string) =>
    `<div class="slider" style="font-family:var(${family})">
      <button data-k="${k}" data-step="-1" aria-label="${s.smaller}">${glyph}</button>
      <input type="range" data-k="${k}" min="0" max="${max}" step="1">
      <button data-k="${k}" data-step="1" aria-label="${s.larger}">${glyph}</button>
    </div>`

  panel.innerHTML = `
    <div class="tabs" role="tablist">
      <button role="tab" data-tab="font">${s.tabFont}</button>
      <button role="tab" data-tab="page">${s.tabPage}</button>
    </div>
    <div data-pane="font">
      <h2>${s.font}</h2>${faces('font', FONTS, 'Aa')}
      <h2>${s.size}</h2>${slider('size', SIZES.length - 1, 'A', '--book')}
      <h2>${s.arabicFont}</h2>${faces('arFont', AR_FONTS, 'بسم')}
      <h2>${s.arabicSize}</h2>${slider('arSize', AR_SCALES.length - 1, 'ع', '--arabic')}
    </div>
    <div data-pane="page">
      <h2>${s.show}</h2>
      <div class="cards two">${LAYERS.map((l) => `<button data-layer="${l}">${s.layers[l]}</button>`).join('')}</div>
      <h2>${s.spacing}</h2>${cards(
        'spacing',
        '',
        s.spacings.map((label, i) => [
          i,
          `<span class="spacing-icon" style="gap:${3 + i * 2}px" role="img" aria-label="${label}"><i></i><i></i><i></i><i></i></span>`,
        ]),
      )}
      <h2>${s.theme}</h2>${cards('theme', 'themes', Object.entries(s.themes))}
      <h2>${s.language}</h2>${cards('lang', '', [['en', 'English'], ['tr', 'Türkçe'], ['de', 'Deutsch']])}
    </div>
    <button class="reset" data-reset>${s.reset}</button>`
  syncPanel()
}

function syncPanel() {
  const values = prefs as unknown as Record<string, unknown>
  for (const b of panel.querySelectorAll<HTMLElement>('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab))
  for (const p of panel.querySelectorAll<HTMLElement>('[data-pane]')) p.hidden = p.dataset.pane !== tab
  for (const b of panel.querySelectorAll<HTMLElement>('[data-v]')) b.setAttribute('aria-pressed', String(String(values[b.dataset.k!]) === b.dataset.v))
  for (const b of panel.querySelectorAll<HTMLElement>('[data-layer]')) b.setAttribute('aria-pressed', String(prefs.layers[b.dataset.layer as Layer]))
  for (const i of panel.querySelectorAll<HTMLInputElement>('input')) {
    i.value = String(values[i.dataset.k!])
    const [less, more] = i.parentElement!.querySelectorAll('button')
    less.disabled = i.value === i.min
    more.disabled = i.value === i.max
  }
  panel.querySelector<HTMLButtonElement>('[data-reset]')!.disabled = Object.entries(defaultLook()).every(([k, v]) => values[k] === v)
}

function applyPrefs() {
  save('prefs', prefs)
  root.lang = prefs.lang
  root.dataset.theme = prefs.theme
  root.style.setProperty('--book', FONTS[prefs.font].css)
  root.style.setProperty('--arabic', AR_FONTS[prefs.arFont].css)
  root.style.setProperty('--fs', `${SIZES[prefs.size] * FONTS[prefs.font].scale}px`)
  root.style.setProperty('--ar-scale', String(AR_SCALES[prefs.arSize] * AR_FONTS[prefs.arFont].scale))
  root.style.setProperty('--lh', String(SPACINGS[prefs.spacing]))
  document.querySelector('meta[name=theme-color]')!.setAttribute('content', THEME_BG[prefs.theme])
  $('btn-toc').ariaLabel = $('bar-title').ariaLabel = t().contents
  $('btn-aa').ariaLabel = t().textSettings
  btnPrev.ariaLabel = t().previous
  btnNext.ariaLabel = t().next
  $('btn-copy').textContent = t().copy
  $('btn-share').textContent = t().share
  $('btn-play').ariaLabel = t().listen
  $('player-head').textContent = t().listen
  $('reciter-label').textContent = t().reciter
  $('player-back').textContent = t().back
  $('mini-open').ariaLabel = t().openPlayer
  $('mini-close').ariaLabel = t().stopAudio
  $('player-seek').ariaLabel = t().position
  $('reciter-prev').ariaLabel = t().prevReciter
  $('reciter-next').ariaLabel = t().nextReciter
  $('surah-prev').ariaLabel = t().prevSurah
  $('surah-next').ariaLabel = t().nextSurah
  $('skip-back').ariaLabel = t().back15
  $('skip-fwd').ariaLabel = t().fwd15
  renderAudio()
}

/** Change a setting and re-paginate, staying on the same ayah. */
function change(set: () => void, rerender = false) {
  set()
  applyPrefs()
  if (rerender) render()
  layout()
  syncPanel()
}

panel.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button')
  if (!b) return
  const values = prefs as unknown as Record<string, unknown>
  const { k, v, step: by, layer } = b.dataset
  if (b.dataset.tab) {
    tab = b.dataset.tab
    syncPanel()
  } else if ('reset' in b.dataset) {
    change(() => Object.assign(prefs, defaultLook()))
  } else if (layer) {
    const l = layer as Layer
    const only = prefs.layers[l] && LAYERS.filter((x) => prefs.layers[x]).length === 1
    if (!only) change(() => (prefs.layers[l] = !prefs.layers[l]), true)
  } else if (k && by) {
    const input = b.parentElement!.querySelector('input')!
    by === '1' ? input.stepUp() : input.stepDown()
    change(() => (values[k] = Number(input.value)))
  } else if (k === 'lang') {
    change(() => (prefs.lang = v as Lang), true)
    renderToc()
    renderPanel()
  } else if (k && v) {
    change(() => (values[k] = typeof values[k] === 'number' ? Number(v) : v))
  }
})

panel.addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement
  change(() => ((prefs as unknown as Record<string, unknown>)[input.dataset.k!] = Number(input.value)))
})

$('btn-aa').addEventListener('click', () => {
  const wasOpen = !panel.hidden
  closeMenus()
  if (wasOpen) return
  veil.hidden = panel.hidden = false
  veil.classList.remove('dim')
  syncPanel()
})
$('btn-mark').addEventListener('click', toggleBookmark)
$('btn-toc').addEventListener('click', openToc)
$('bar-title').addEventListener('click', openToc)
veil.addEventListener('click', closeMenus)
toc.addEventListener('click', (e) => {
  // a surah link closes the drawer too, even when it is the current surah
  if ((e.target as Element).closest('a, button')) closeMenus()
})

// ---------- selection: copy or share with the verse reference ----------

let picked = ''
let selTimer = 0

document.addEventListener('selectionchange', () => {
  const sel = getSelection()
  const body = sel && !sel.isCollapsed && flow.contains(sel.anchorNode) ? sel.toString().trim() : ''
  clearTimeout(selTimer)
  if (!sel || !body) {
    // keep the bar up briefly: tapping one of its buttons can clear the selection first
    selTimer = window.setTimeout(() => (selbar.hidden = true), 250)
    return
  }
  const range = sel.getRangeAt(0)
  const ayahAt = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('.ayah')?.dataset
  const first = ayahAt(range.startContainer)
  const last = ayahAt(range.endContainer)
  const surah = Number((first ?? last)?.s) || pos.surah
  let from = Number(first?.n) || 0
  let to = Number(last?.s) === surah ? Number(last?.n) || 0 : 0 // a selection running into the next surah cites its start
  if (to > from && range.endOffset === 0) to-- // selection ends at the very start of the next ayah
  from ||= to
  const ref = [surahName(surah), from ? `${surah}:${from}${to > from ? `–${to}` : ''}` : ''].filter(Boolean).join(' ')
  picked = `${body}\n\n— ${t().quran}, ${ref}`
  $('sel-ref').textContent = ref
  $('btn-copy').textContent = t().copy
  $('btn-share').hidden = !navigator.share
  selbar.hidden = false
})

selbar.addEventListener('mousedown', (e) => e.preventDefault()) // keep the selection while clicking the bar
$('btn-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(picked)
  } catch {
    document.execCommand('copy') // older browsers: copies the bare selection
  }
  $('btn-copy').textContent = t().copied
  clearTimeout(selTimer)
  selbar.hidden = false
  selTimer = window.setTimeout(() => getSelection()?.removeAllRanges(), 900)
})
$('btn-share').addEventListener('click', () => {
  navigator.share({ text: picked }).catch(() => {}) // dismissing the share sheet rejects
})

// ---------- listening ----------
// One recording per surah. ▶ opens the player screen for the surah being read; closing it leaves
// a mini bar above the status line. The audio is independent of the reader from then on: it keeps
// its own surah while you read elsewhere, and nothing switches surah or reciter on its own.

const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M5 5h2.5v14H5zM20 5v14L9 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M16.5 5H19v14h-2.5zM4 5v14l11-7z"/></svg>',
}

let reciters: Reciter[] = []
const audio = new Audio()
audio.preload = 'metadata'
const player = $('player')
const mini = $('mini')
const seek = $<HTMLInputElement>('player-seek')
let audioSurah = 0 // surah loaded in the player, 0 when it is closed
let audioReciter: Reciter | undefined
let audioFor = '' // the view ▶ was pressed on, so pressing it again there resumes
let queue: number[] = [] // surahs of the day's reading still to come
let stopAt = 0 // where the day's reading ends in its last recording, as a fraction; 0 = play to the end
let audioFailed = false
let resumeAt = 0 // fraction to jump to once the next recording knows its length
let resumeLead = 0 // seconds to start before that point
let seeking = false

/** The chosen reciter if they have this surah (`whole`: all of it), otherwise the first one who has all of it. */
const reciterFor = (surah: number, whole = false) =>
  reciters.find((r) => r.id === prefs.reciter && (whole ? r.surahs[surah] : trackFor(r, surah))) ?? reciters.find((r) => r.surahs[surah])

// There is no per-ayah timing for these recordings. An ayah's place in a recording is estimated
// from how much of the surah's text comes before it, which is close but not exact.
const lettersIn = (ayahs: string[]) => ayahs.reduce((n, a) => n + a.replace(/[^\u0621-\u064A\u0671]/g, '').length, 0)
function fractionBefore(surah: number, ayah: number) {
  const ar = texts.get(surah)?.ar
  return ar && ayah > 1 ? lettersIn(ar.slice(0, ayah - 1)) / lettersIn(ar) : 0
}

const clock = (s: number) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '')

function renderAudio() {
  $<HTMLButtonElement>('btn-play').disabled = reciters.length > 0 && !reciterFor(pos.surah)
  $('btn-play').innerHTML = audio.paused ? ICON.play : ICON.pause
  $('btn-play').ariaLabel = audio.paused ? t().listen : t().pause
  mini.hidden = !audioSurah
  const reciter = audioSurah ? audioReciter : undefined
  if (!reciter) return
  const meta = surahs[audioSurah - 1]
  const passage = trackFor(reciter, audioSurah)?.passage
  const toggle = audio.paused ? ICON.play : ICON.pause
  const available = reciters.filter((r) => trackFor(r, audioSurah))

  $('player-ar').textContent = meta.nameAr
  $('player-name').textContent = `${audioSurah}. ${surahName(audioSurah)}`
  $('player-sub').textContent = passage
    ? `${audioSurah}:${passage.from}${passage.to > passage.from ? `–${passage.to}` : ''}`
    : `${meta.ayahCount} ${t().ayahs}`
  $('reciter-name').textContent = reciter.name
  $('reciter-count').textContent = `${available.indexOf(reciter) + 1} / ${available.length}`
  $<HTMLButtonElement>('reciter-prev').disabled = $<HTMLButtonElement>('reciter-next').disabled = available.length < 2
  $<HTMLButtonElement>('surah-prev').disabled = audioSurah === 1
  $<HTMLButtonElement>('surah-next').disabled = audioSurah === 114
  $('player-toggle').innerHTML = $('mini-toggle').innerHTML = toggle
  $('player-toggle').ariaLabel = $('mini-toggle').ariaLabel = audio.paused ? t().play : t().pause
  $('player-note').textContent = audioFailed ? t().audioError : ''
  $('mini-title').textContent = surahName(audioSurah)
  $('mini-sub').textContent = reciter.name
  renderTime()
}

function renderTime() {
  const length = audio.duration
  const at = seeking ? (Number(seek.value) / 1000) * length : audio.currentTime
  if (!seeking) seek.value = String(Math.round((at / length) * 1000) || 0)
  $('player-now').textContent = clock(length) && clock(at)
  $('player-left').textContent = clock(length - at) && `-${clock(length - at)}`
  $('mini-fill').style.width = `${(at / length) * 100 || 0}%`
}

function loadAudio(surah: number, play: boolean, fraction = 0, whole = false, lead = 0) {
  const reciter = reciterFor(surah, whole)
  const track = reciter && trackFor(reciter, surah)
  if (!track) return
  audioSurah = surah
  audioReciter = reciter
  audioFailed = false
  resumeAt = fraction
  resumeLead = lead
  audio.src = track.url
  if (play) audio.play().catch(() => {})
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: surahName(surah), artist: reciter.name })
  renderAudio()
}

const toggleAudio = () => (audio.paused ? audio.play().catch(() => {}) : audio.pause())

/**
 * ▶ in the top bar starts playing right away, with the mini bar for control: the day's reading
 * from its first ayah to its last, or the surah from the ayah at the top of the page.
 */
function playHere() {
  if (!audio.paused) return audio.pause()
  const here = day ? `day:${day}` : `surah:${pos.surah}`
  if (audioSurah && audioFor === here) return void audio.play().catch(() => {})
  if (day) {
    const [s1, a1, s2, a2] = plan[day - 1]
    queue = Array.from({ length: s2 - s1 }, (_, i) => s1 + 1 + i)
    stopAt = a2 < surahs[s2 - 1].ayahCount ? fractionBefore(s2, a2 + 1) : 0
    loadAudio(s1, true, fractionBefore(s1, a1), true, 4)
  } else {
    queue = []
    stopAt = 0
    loadAudio(pos.surah, true, fractionBefore(pos.surah, pos.ayah), true, 4)
  }
  audioFor = here
}

/** The full player screen; optional, opened from the mini bar. */
function openPlayer() {
  if (!audioSurah) return
  closeMenus()
  player.hidden = false
  $('player-toggle').focus()
}

function minimizePlayer() {
  player.hidden = true
}

function stopAudio() {
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
  audioSurah = 0
  audioFor = ''
  queue = []
  stopAt = 0
  player.hidden = true
  renderAudio()
}

/** Next or previous reciter who has this surah; playback carries on from the same point. */
function switchReciter(by: number) {
  const available = reciters.filter((r) => trackFor(r, audioSurah))
  const current = audioReciter
  if (available.length < 2 || !current) return
  const next = available[(available.indexOf(current) + by + available.length) % available.length]
  const whole = !!current.surahs[audioSurah] && !!next.surahs[audioSurah]
  const fraction = whole && audio.duration ? audio.currentTime / audio.duration : 0
  prefs.reciter = next.id
  save('prefs', prefs)
  loadAudio(audioSurah, !audio.paused, fraction)
}

function switchSurah(by: number) {
  const surah = audioSurah + by
  if (!(surah >= 1 && surah <= 114)) return
  // leaving the passage ▶ started: from here on it is plain surah-by-surah listening
  audioFor = ''
  queue = []
  stopAt = 0
  loadAudio(surah, !audio.paused)
}

const skip = (seconds: number) => {
  if (audio.duration) audio.currentTime = Math.min(Math.max(audio.currentTime + seconds, 0), audio.duration)
}

audio.addEventListener('loadedmetadata', () => {
  if (resumeAt) audio.currentTime = Math.max(resumeAt * audio.duration - resumeLead, 0)
  resumeAt = 0
  renderTime()
})
audio.addEventListener('timeupdate', () => {
  renderTime()
  // the end of the day's reading, with a margin because the place is an estimate
  if (stopAt && !queue.length && audio.duration && audio.currentTime > stopAt * audio.duration + 8) {
    stopAt = 0
    audio.pause()
  }
})
audio.addEventListener('ended', () => {
  const next = queue.shift()
  if (next) loadAudio(next, true, 0, true)
})
audio.addEventListener('error', () => {
  audioFailed = !!audioSurah
  renderAudio()
})
for (const type of ['play', 'pause', 'ended']) audio.addEventListener(type, renderAudio)
seek.addEventListener('input', () => {
  seeking = true
  renderTime()
})
seek.addEventListener('change', () => {
  seeking = false
  if (audio.duration) audio.currentTime = (Number(seek.value) / 1000) * audio.duration
  seek.blur() // so the arrow keys go back to switching reciters
})
$('btn-play').addEventListener('click', playHere)
$('mini-open').addEventListener('click', openPlayer)
$('mini-toggle').addEventListener('click', toggleAudio)
$('mini-close').addEventListener('click', stopAudio)
$('player-min').addEventListener('click', minimizePlayer)
$('player-toggle').addEventListener('click', toggleAudio)
$('reciter-prev').addEventListener('click', () => switchReciter(-1))
$('reciter-next').addEventListener('click', () => switchReciter(1))
$('surah-prev').addEventListener('click', () => switchSurah(-1))
$('surah-next').addEventListener('click', () => switchSurah(1))
$('skip-back').addEventListener('click', () => skip(-15))
$('skip-fwd').addEventListener('click', () => skip(15))
$('surah-prev').innerHTML = ICON.prev
$('surah-next').innerHTML = ICON.next
loadReciters(import.meta.env.BASE_URL).then((list) => {
  reciters = list
  renderAudio()
})

/** Keys while the player screen is open. */
function playerKey(e: KeyboardEvent) {
  if (e.key === 'Escape') minimizePlayer()
  else if (e.target instanceof HTMLInputElement) return // the position slider uses the arrows
  else if (e.key === 'ArrowLeft') switchReciter(-1)
  else if (e.key === 'ArrowRight') switchReciter(1)
  else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) toggleAudio()
  else return
  e.preventDefault()
}

// ---------- page turning ----------
// ---------- first visit: choose the language ----------
// English or Turkish sets the interface language and which translation is shown beside the
// Arabic and its transliteration; "both" shows the two translations. All of it can be changed
// later under Aa.

const welcome = $('welcome')
welcome.hidden = prefs.welcomed
welcome.addEventListener('click', (e) => {
  const choice = (e.target as Element).closest<HTMLElement>('[data-choice]')?.dataset.choice
  if (!choice) return
  prefs.lang = choice === 'both' ? (native === 'tr' ? 'tr' : 'en') : (choice as Lang)
  prefs.layers = { ar: true, tl: true, tr: choice === 'tr' || choice === 'both', en: choice === 'en' || choice === 'both', de: choice === 'de' }
  prefs.welcomed = true
  welcome.hidden = true
  applyPrefs() // saves
  renderToc()
  renderPanel()
  render()
  layout()
})

// the rows for a reading's start and end jump to that ayah's page
flow.addEventListener('click', (e) => {
  const target = e.target as Element
  const go = target.closest<HTMLElement>('[data-go]')
  if (go) showPage(ayahPages[Number(go.dataset.go) - 1] ?? 0)
  // Listen: start the day's recitation in the mini player and stay on the page
  else if (target.closest('[data-listen]') && audio.paused) playHere()
})

// Tapping or clicking the page never turns it, so the text stays free for selecting.
// Pages turn by swipe, the arrow buttons, the keyboard, or the wheel.

btnPrev.addEventListener('click', () => turn(-1))
btnNext.addEventListener('click', () => turn(1))

let touch: { x: number; y: number; at: number; hadSelection: boolean } | null = null
viewport.addEventListener(
  'touchstart',
  (e) => {
    const p = e.touches[0]
    touch = e.touches.length === 1 ? { x: p.clientX, y: p.clientY, at: Date.now(), hadSelection: !!String(getSelection()) } : null
  },
  { passive: true },
)
viewport.addEventListener(
  'touchend',
  (e) => {
    if (!touch) return
    const { x, y, at, hadSelection } = touch
    const dx = e.changedTouches[0].clientX - x
    const dy = e.changedTouches[0].clientY - y
    touch = null
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 40) return
    // long presses and drags on a selection are text selection, not swipes
    if (hadSelection || String(getSelection()) || Date.now() - at > 600) return
    turn((Math.abs(dx) > Math.abs(dy) ? dx : dy) < 0 ? 1 : -1)
  },
  { passive: true },
)

addEventListener('keydown', (e) => {
  if (!welcome.hidden) return
  if (!player.hidden) return e.metaKey || e.ctrlKey || e.altKey ? undefined : playerKey(e)
  if (e.key === 'Escape') return closeMenus()
  if (!veil.hidden || e.metaKey || e.ctrlKey || e.altKey) return
  if (e.target instanceof HTMLButtonElement && e.key === ' ') return
  const k = e.key
  if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) turn(1)
  else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || (k === ' ' && e.shiftKey)) turn(-1)
  else return
  e.preventDefault()
})

let wheelAt = 0
document.querySelector('.page')!.addEventListener(
  'wheel',
  (e) => {
    const w = e as WheelEvent
    if (w.ctrlKey) return // pinch zoom
    w.preventDefault() // a sideways trackpad swipe must not trigger browser back/forward
    const v = Math.abs(w.deltaY) > Math.abs(w.deltaX) ? w.deltaY : w.deltaX
    if (Math.abs(v) < 12 || Date.now() - wheelAt < 450) return
    wheelAt = Date.now()
    turn(v > 0 ? 1 : -1)
  },
  { passive: false },
)

// The browser may scroll the clipped page itself (find-in-page, dragging a selection
// past the edge): turn to the page it revealed instead.
viewport.addEventListener('scroll', () => {
  if (!viewport.scrollLeft && !viewport.scrollTop) return
  const p = Math.round((page * step + viewport.scrollLeft) / step)
  viewport.scrollLeft = viewport.scrollTop = 0
  if (p !== page) showPage(p, false)
})

function hideHint() {
  if (hint.hidden) return
  hint.hidden = true
  save('hint', { seen: true })
}

if (matchMedia('(pointer: coarse)').matches && !load('hint', { seen: false }).seen) {
  hint.textContent = t().hint
  hint.hidden = false
  setTimeout(hideHint, 6000)
}

addEventListener('hashchange', route)
new ResizeObserver(layout).observe(viewport)
document.fonts.addEventListener('loadingdone', layout) // glyph metrics change the pagination

applyPrefs()
renderToc()
renderPanel()
route()
