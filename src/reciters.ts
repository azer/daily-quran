// Recitations the reader can play, one audio file per surah.
//
// Remote sets stream from the Internet Archive (community uploads; check the rights before
// publishing a site that uses them). Local files are picked up automatically: drop them in
// `public/audio/<reciter id>/` and run `npm run data:build`. File names say what they hold:
//   036.mp3          the whole of surah 36
//   002-255.m4a      a passage: surah 2, ayah 255
//   002-285-286.mp3  a passage: surah 2, ayahs 285 to 286
// (.mp3 or .m4a). A local file wins over a remote one, and a folder with an unknown id becomes a
// new reciter. A reciter only shows as available for the surahs they have something for.

const IA = 'https://archive.org/download/'
const pad = (n: number) => String(n).padStart(3, '0')
const files = (item: string, names: Record<number, string>) =>
  Object.fromEntries(Object.entries(names).map(([n, name]) => [n, IA + item + '/' + encodeURIComponent(name)]))

export interface Reciter {
  id: string
  name: string
  /** surah number -> audio URL of the whole surah */
  surahs: Record<number, string>
  /** recordings of only part of a surah */
  passages?: Passage[]
}

export interface Passage {
  surah: number
  from: number
  to: number
  url: string
}

/** What a reciter can play for a surah: the whole of it if they have it, else their first passage. */
export function trackFor(reciter: Reciter, surah: number): { url: string; passage?: Passage } | undefined {
  if (reciter.surahs[surah]) return { url: reciter.surahs[surah] }
  const passage = reciter.passages?.find((p) => p.surah === surah)
  return passage && { url: passage.url, passage }
}

const DANIS = ["001-Fatiha Suresi.mp3", "002-Bakara Suresi.mp3", "003-Âl-i İmran Suresi.mp3", "004-Nisa Suresi.mp3", "005-Maide Suresi.mp3", "006-En’âm Suresi.mp3", "007-A’raf Suresi.mp3", "008-Enfal Suresi.mp3", "009-Tevbe Suresi.mp3", "010-Yunus Suresi.mp3", "011-Hud Suresi.mp3", "012-Yusuf Suresi.mp3", "013-Ra’d Suresi.mp3", "014-İbrahim Suresi.mp3", "015-Hicr Suresi.mp3", "016-Nahl Suresi.mp3", "017-İsra Suresi.mp3", "018-Kehf Suresi.mp3", "019-Meryem Suresi.mp3", "020-Taha Suresi.mp3", "021-Enbiya Suresi.mp3", "022-Hac Suresi.mp3", "023-Mü’minun Suresi.mp3", "024-Nur Suresi.mp3", "025-Furkan Suresi.mp3", "026-Şuara Suresi.mp3", "027-Neml Suresi.mp3", "028-Kasas Suresi.mp3", "029-Ankebut Suresi.mp3", "030-Rum Suresi.mp3", "031-Lokman Suresi.mp3", "032-Secde Suresi.mp3", "033-Ahzap Suresi.mp3", "034-Sebe Suresi.mp3", "035-Fatır Suresi.mp3", "036-Yasin Suresi.mp3", "037-Saffat Suresi.mp3", "038-Sad Suresi.mp3", "039-Zümer Suresi.mp3", "040-Mü’min Suresi.mp3", "041-Fussilet Suresi.mp3", "042-Şura Suresi.mp3", "043-Zuhruf Suresi.mp3", "044-Duhan Suresi.mp3", "045-Casiye Suresi.mp3", "046-Ahkaf Suresi.mp3", "047-Muhammed Suresi.mp3", "048-Fetih Suresi.mp3", "049-Hucurat Suresi.mp3", "050-Kaf Suresi.mp3", "051-Zâriyat Suresi.mp3", "052-Tur Suresi.mp3", "053-Necm Suresi.mp3", "054-Kamer Suresi.mp3", "055-Rahman Suresi.mp3", "056-Vakia Suresi.mp3", "057-Hadid Suresi.mp3", "058-Mücadele Suresi.mp3", "059-Haşr Suresi.mp3", "060-Mümtehine Suresi.mp3", "061-Saf Suresi.mp3", "062-Cum’a Suresi.mp3", "063-Münafikun Suresi.mp3", "064-Tegabün Suresi.mp3", "065-Talak Suresi.mp3", "066-Tahrim Suresi.mp3", "067-Mülk Suresi.mp3", "068-Kalem Suresi.mp3", "069-Hakka Suresi.mp3", "070-Mearic Suresi.mp3", "071-Nuh Suresi.mp3", "072-Cin Suresi.mp3", "073-Müzzemmil Suresi.mp3", "074-Müddessir Suresi.mp3", "075-Kıyamet Suresi.mp3", "076-İnsan Suresi.mp3", "077-Mürselat Suresi.mp3", "078-Nebe Suresi.mp3", "079-Naziat Suresi.mp3", "080-Abese Suresi.mp3", "081-Tekvir Suresi.mp3", "082-İnfitar Suresi.mp3", "083-Mutaffifin Suresi.mp3", "084-İnşikak Suresi.mp3", "085-Büruc Suresi.mp3", "086-Tarık Suresi.mp3", "087-A’la Suresi.mp3", "088-Gaşiye Suresi.mp3", "089-Fecr Suresi.mp3", "090-Beled Suresi.mp3", "091-Şems Suresi.mp3", "092-Leyl Suresi.mp3", "093-Duha Suresi.mp3", "094-İnşirah Suresi.mp3", "095-Tin Suresi.mp3", "096-Alak Suresi.mp3", "097-Kadir Suresi.mp3", "098-Beyyine Suresi.mp3", "099-Zilzâl Suresi.mp3", "100-Adiyat Suresi.mp3", "101-Kari’a Suresi.mp3", "102-Tekasür Suresi.mp3", "103-Asr Suresi.mp3", "104-Hümeze Suresi.mp3", "105-Fil Suresi.mp3", "106-Kureyş Suresi.mp3", "107-Ma’un Suresi.mp3", "108-Kevser Suresi.mp3", "109-Kâfirun Suresi.mp3", "110-Nasr Suresi.mp3", "111-Tebbet Suresi.mp3", "112-İhlas Suresi.mp3", "113-Felak Suresi.mp3", "114-Nas Suresi.mp3"]

export const RECITERS: Reciter[] = [
  {
    id: 'bunyamin-topcuoglu',
    name: 'Bünyamin Topçuoğlu',
    surahs: Object.fromEntries(Array.from({ length: 114 }, (_, i) => [i + 1, `${IA}bunyamin_topcuoglu/${pad(i + 1)}.mp3`])),
  },
  {
    id: 'ishak-danis',
    name: 'İshak Danış',
    surahs: files('ishak-Danis', Object.fromEntries(DANIS.map((name, i) => [i + 1, name]))),
  },
]

/** Merge in the local files listed by scripts/build-data.mjs (public/audio/index.json). */
export async function loadReciters(base: string): Promise<Reciter[]> {
  const list = RECITERS.map((r) => ({ ...r, surahs: { ...r.surahs } }))
  try {
    const local: Record<string, string[]> = await (await fetch(`${base}audio/index.json`)).json()
    for (const [id, names] of Object.entries(local)) {
      let reciter = list.find((r) => r.id === id)
      if (!reciter) list.push((reciter = { id, name: id.replace(/-/g, ' ').replace(/\b\p{L}/gu, (c) => c.toUpperCase()), surahs: {} }))
      for (const name of names) {
        const [, surah, from, to] = /^(\d{3})(?:-(\d{1,3}))?(?:-(\d{1,3}))?\./.exec(name) ?? []
        const url = `${base}audio/${id}/${name}`
        if (!surah) continue
        if (!from) reciter.surahs[Number(surah)] = url
        else (reciter.passages ??= []).unshift({ surah: Number(surah), from: Number(from), to: Number(to ?? from), url })
      }
    }
  } catch {
    // no local audio: remote sets only
  }
  return list
}
