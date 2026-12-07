# daily-quran

A reading from the Quran for each day of the Hijri year, in a reader that looks and behaves like a Kindle e-ink screen: paginated, grayscale, no animations.

Running at [dailyquran.run](https://dailyquran.run).

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # type-check + production build in dist/
```

Needs Node 18+. (Vite is pinned to v6 because v7+ requires Node 20.19 / 22.12.)

## Data

`data/` holds the full text, one JSON file per edition, all 114 surahs / 6,236 ayahs:

| File | Content |
| --- | --- |
| `ar.uthmani.json` | Original Arabic, Uthmani script (Tanzil text) |
| `en.transliteration.json` | Latin-letter transliteration for readers who can't read Arabic script |
| `en.sahih.json` | English translation, Saheeh International |
| `tr.diyanet.json` | Turkish translation, Diyanet İşleri |
| `de.bubenheim.json` | German translation, Bubenheim & Elyas |
| `surahs.json` | Surah names (Arabic, English, Turkish), meaning (English, German), revelation place, ayah count |

Each edition file is `{ edition, surahs: [{ number, ayahs: [text, ...] }] }`; ayah `n` is `ayahs[n - 1]`.

The source prefixes the basmala to the first ayah of each surah. It is stripped from the Arabic
text (it is ayah 1 only in Al-Fatiha) and the reader draws it as a heading instead.

- `npm run data:fetch` re-creates `data/` from [api.alquran.cloud](https://alquran.cloud/api) (`-- --force` to bypass the cache in `.cache/`).
- `npm run data:build` splits `data/` into `public/quran/<surah>.json`, which is what the site loads. It runs automatically before `dev` and `build`.

## Daily Quran

The start page (`#/`) is today's reading, "Daily Quran: Day N": one of 354 daily readings that
together cover the whole Quran in one Hijri year. Day 1 is 1 Muharram; the 355th day of a leap
year repeats day 354. `#/day/175` opens any other day. Dates come from the browser's Umm al-Qura
calendar, which can be a day off from a local calendar.

The first page is the opening: the Hijri date with the solar date under it, a one-line intro
saying what the passage is about, where the reading starts and ends (surah and ayah, plus the page
of the standard 604-page Medina mushaf and the juz, so it can be found in a printed copy; tapping
a row jumps there), and a bar per day of the month showing how long each reading is. The
passage starts on the second page. The last page links to the day before and after and charts the
length of every reading in the year; tapping a bar opens that day.

The intros (`data/intros.json`, in English, Turkish, German and Arabic) name the subject of the passage
and nothing more. They are shown in the interface language, or in Arabic when the Arabic text is
the only one shown.

How the days are cut (`npm run data:plan`, `scripts/make-plan.mjs`, result in `data/plan.json`):
the Quran's own passage units are the 556 rukus, each a complete subject that starts and ends on
an ayah. A day is one or more whole rukus, grouped so the days are as even in length as the rukus
allow, and so a day rarely runs from the middle of one surah into another.

## First visit

The first time the app opens it asks for a language: English, Türkçe, Deutsch, or Türkçe + English. That sets the
interface language and which translation is shown beside the Arabic and its transliteration. The
choice is saved with the other settings and can be changed any time under **Aa → Page**.

## Reader

- **Turn pages**: swipe on touch screens; arrow buttons (bottom corners on phones, beside the page on wide screens); arrow keys, space, PageUp/PageDown; mouse wheel or trackpad. Tapping or clicking the page never turns it, so text is always free to select.
- **Select text**: selection shows a bar in place of the status line with the verse reference, Copy (text plus citation) and Share.
- **☰ / title**: contents drawer: Daily Quran, the place you last read in a surah, your bookmarks, then all 114 surahs.
- **Aa**: bottom sheet on phones, popover on wide screens; changes apply live to the page behind it. *Font* tab: typeface and size for the translation text, typeface and size for the Arabic. *Page* tab: which texts to show (Arabic, transliteration, Turkish, German, English, in that order), line spacing, theme (Paper, White, Dark), interface language.
- **Bookmarks**: the ribbon in the top bar bookmarks the page (the first ayah that starts on it) and is filled on bookmarked pages; tap again to remove. Bookmarks are listed with surah, ayah, mushaf page and juz at the top of the contents drawer, above the surah list.
- **Position** is remembered, and the URL is always a link to the current place: `#/2/255` is surah 2, ayah 255.

## Listening

▶ in the top bar starts playing at once and shows a mini bar above the status line: play/pause,
what is playing, and ✕ to stop. On a day's reading it plays that passage (continuing through the
surahs it spans, and stopping at its end); in a surah it plays from the ayah at the top of the page.

Recordings are one file per surah with no per-ayah timing, so the place of an ayah inside a
recording is estimated from how much of the surah's text comes before it. Playback can start or
stop some seconds off, more in long surahs.

Tapping the mini bar opens the optional full player screen: the surah, the reciter with ‹ › to
switch (also the left/right arrow keys; only reciters who have that surah are offered), position,
±15 s, play/pause and previous/next surah. ‹ Back or Esc returns to the reader. Audio keeps playing
while you read anywhere.

Reciters are defined in `src/reciters.ts`. A reciter can be chosen only for the surahs they have
something for:

| Reciter | Coverage | Source |
| --- | --- | --- |
| Bünyamin Topçuoğlu | all 114 | Internet Archive stream |
| İshak Danış | all 114 | Internet Archive stream |
| Abdullah Altun | Yasin (36) | local file `public/audio/abdullah-altun/036.m4a`, from YouTube |
| Agah Terzi | Ayat al-Kursi (2:255) | local file `public/audio/agah-terzi/002-255.m4a`, from YouTube |

To add recordings yourself, drop files in `public/audio/<reciter id>/` and run `npm run data:build`
(`.mp3` or `.m4a`). The file name says what the file holds:

| Name | Holds |
| --- | --- |
| `036.mp3` | the whole of surah 36 |
| `002-255.m4a` | a passage: surah 2, ayah 255 |
| `002-285-286.mp3` | a passage: surah 2, ayahs 285 to 286 |

A passage makes the reciter selectable in that surah, labelled with the ayahs. Local files win over streamed ones, and a folder with a new id becomes a new reciter.
`public/audio` is git-ignored.

The Internet Archive items are community uploads without a stated licence. Fine for trying things
out; get the reciters' permission before publishing a site that uses them.

`reciters.html` is a separate dev page used to choose reciters by ear; it is not part of the build.

The chrome (top bar, drawer, settings, selection-safe swipe handling) follows the reader in the `why-islam` project.

## Layout

- `src/main.ts` – routing, pagination, settings, input
- `src/style.css` – the e-ink look
- `src/strings.ts` – UI text (English, Turkish, German)
- `src/reciters.ts` – recitations
- `scripts/` – data download, per-surah split, the 365-day plan

Pagination uses a CSS multi-column flow: the surah is laid out in page-sized columns and a page turn
shifts the flow by one column. The position is stored as an ayah, so it survives font and window changes.
