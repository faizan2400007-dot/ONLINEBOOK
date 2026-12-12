import type { LiveChapter } from './library'

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }

function romanToInt(input: string): number | null {
  const s = input.toUpperCase()
  if (!/^[IVXLCDM]+$/.test(s)) return null
  let n = 0
  let prev = 0
  for (const c of s) {
    const v = ROMAN[c] ?? 0
    n += v > prev ? v - 2 * prev : v
    prev = v
  }
  return n > 0 ? n : null
}

export function chapterNumber(title: string): number | null {
  const t = title.replace(/[[\]]/g, ' ').replace(/\s+/g, ' ').trim()
  const arabic = t.match(/\b(?:chapter|book|part|letter|canto|stave|poem)\s+([0-9]+)\b/i)
  if (arabic) return Number(arabic[1])
  const roman = t.match(/\b(?:chapter|book|part|letter|canto|stave|poem)\s+([IVXLCDM]+)\b/i)
  if (roman) return romanToInt(roman[1])
  return null
}

export function presentChapterTitle(raw: string): string {
  const t = raw
    .replace(/[[\]_*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.\s]+$/, '')
  const m = t.match(/^(chapter|book|part|letter|canto|stave|poem)\s+([0-9]+|[IVXLCDM]+)\b[\s.:\-—–]*(.*)$/i)
  if (!m) return t
  const kind = m[1].toLowerCase()
  const label = kind.charAt(0).toUpperCase() + kind.slice(1)
  const token = /[0-9]/.test(m[2]) ? String(Number(m[2])) : m[2].toUpperCase()
  const rest = (m[3] || '').replace(/^[\s.:\-—–]+/, '').replace(/\.+$/, '').trim()
  return rest ? `${label} ${token} · ${rest}` : `${label} ${token}`
}

function paragraphBlocks(lines: string[]): { start: number; lines: string[] }[] {
  const blocks: { start: number; lines: string[] }[] = []
  let i = 0
  while (i < lines.length) {
    if (!lines[i].trim()) { i++; continue }
    const start = i
    const chunk: string[] = []
    while (i < lines.length && lines[i].trim()) {
      chunk.push(lines[i].trim())
      i++
    }
    blocks.push({ start, lines: chunk })
  }
  return blocks
}

function paragraphIsProse(chunk: string[]): boolean {
  const reflowed = chunk.join(' ').replace(/\s+/g, ' ').trim()
  if (reflowed.length < 110) return false
  const letters = reflowed.replace(/[^A-Za-z]/g, '')
  const lower = (letters.match(/[a-z]/g) || []).length
  if (!letters.length || lower / letters.length < 0.55) return false
  if (!/[.!?](?:\s|$)/.test(reflowed)) return false
  const tocish = chunk.filter((l) =>
    /^[IVXLCDM]+[.)]?\s*$/i.test(l) ||
    /^[IVXLCDM]+[.)]\s+\S/.test(l) ||
    /^(chapter|book|part|page)\b/i.test(l) ||
    /^\d+\s*$/.test(l)
  ).length
  if (chunk.length >= 3 && tocish / chunk.length > 0.45) return false
  const avg = chunk.reduce((sum, l) => sum + l.length, 0) / chunk.length
  if (chunk.length >= 5 && avg < 46) return false
  const joined = chunk.join(' ')
  if (/drawn by|engraved by|head-pieces|all rights reserved|ticknor|osgood/i.test(joined)) return false
  return true
}

function looksLikeTitlePage(lines: string[]): boolean {
  const head = lines.slice(0, 50).join('\n')
  return /\b(contents|table of contents|copyright|illustrated)\b/i.test(head)
}

function stripContentsPreamble(text: string): string {
  const lines = text.split('\n')
  if (!looksLikeTitlePage(lines)) return stripLeadingIndex(text)
  const contentsAt = lines.findIndex((l) => /^\s*(contents|table of contents)\.?\s*$/i.test(l.trim()))
  const blocks = paragraphBlocks(lines)
  const eligible = contentsAt >= 0 ? blocks.filter((b) => b.start > contentsAt) : blocks
  const prose = eligible.find((b) => paragraphIsProse(b.lines))
  if (!prose) return text
  return lines.slice(prose.start).join('\n')
}

function stripLeadingIndex(text: string): string {
  const lines = text.split('\n')
  let i = 0
  let skipped = 0
  while (i < lines.length && skipped < 24) {
    const t = lines[i].trim()
    if (!t) { i++; continue }
    if (/^(introduction|[IVXLCDM]{1,8}|poem\s+\d+)\.?$/i.test(t)) { i++; skipped++; continue }
    break
  }
  return skipped >= 3 ? lines.slice(i).join('\n') : text
}

function isShoutLine(line: string): boolean {
  const letters = line.replace(/[^A-Za-z]/g, '')
  if (letters.length < 8 || line.length > 90) return false
  const upper = (letters.match(/[A-Z]/g) || []).length
  return upper / letters.length > 0.85
}

function isAdParagraph(p: string): boolean {
  if (/grosset|ask for complete free list|popular copyrighted fiction|chiswick press|typo fixed|spelling normalized|transcriber|most illustrations have been linked/i.test(p)) return true
  const shouts = p.match(/\b[A-Z]{4,}\b/g) || []
  const lowers = p.match(/[a-z]{4,}/g) || []
  if (shouts.length >= 5 && lowers.length <= 2) return true
  const lines = p.split('\n').map((l) => l.trim()).filter(Boolean)
  if (lines.length >= 3 && lines.every(isShoutLine)) return true
  return false
}

function stripTrailingApparatus(text: string): string {
  const cutters = [
    /\n[^\n]{0,40}\*{2,}\s*END OF THE PROJECT GUTENBERG/i,
    /\nEnd of (the )?Project Gutenberg/i,
    /\nTRANSCRIBER[’']S NOTES\b/i,
    /\nDETECTIVE STORIES\b/i,
    /\nMay be had wherever books are sold/i,
    /\n_?Ask for Complete free list/i,
    /\nCambridge: Electrotyped/i,
    /\nCHISWICK PRESS/i,
    /\nGROSSET & DUNLAP/i,
    /\n_?There[’']s More to Follow!?_?/i,
    /\n[ \t]*More stories of the sort you like/i,
  ]
  let cut = text.length
  for (const re of cutters) {
    const i = text.search(re)
    if (i > 200 && i < cut) cut = i
  }
  text = text.slice(0, cut)
  const theEnd = text.search(/\n[ \t]*THE END[ \t]*(?:\n|$)/)
  if (theEnd > text.length * 0.72) text = text.slice(0, theEnd).replace(/\s+$/, '')
  const illus = text.lastIndexOf('\n[Illustration]')
  if (illus > text.length * 0.8) text = text.slice(0, illus)
  return text
}

function isJunkParagraph(p: string): boolean {
  const t = p.trim()
  if (!t) return true
  if (/^\[?\s*illustration\b/i.test(t) && t.length < 280) return true
  if (/^_?copyright\b/i.test(t) && t.length < 220) return true
  if (/project gutenberg/i.test(t)) return true
  if (/^(chiswick press|grosset)/i.test(t)) return true
  return false
}

function reflowParagraph(p: string): string {
  const lines = p.split('\n').map((l) => l.trim()).filter(Boolean)
  if (!lines.length) return ''
  const short = lines.filter((l) => l.length < 46).length
  if (lines.length >= 3 && short / lines.length > 0.72) return lines.join('\n')
  return lines.join(' ').replace(/\s+/g, ' ').trim()
}

export function cleanChapterBody(raw: string): string {
  let text = (raw || '').replace(/\r\n/g, '\n').replace(/\u00a0/g, ' ')
  const endMark = text.search(/\n[^\n]{0,40}\*{2,}\s*END OF THE PROJECT GUTENBERG/i)
  if (endMark > 300) text = text.slice(0, endMark)
  const endWords = text.search(/\nEnd of (the )?Project Gutenberg/i)
  if (endWords > 300) text = text.slice(0, endWords)
  text = stripTrailingApparatus(text)
  text = text
    .replace(/\[Illustration:[^\]]*\]/gi, '')
    .replace(/\[_?Copyright[^\]]*\]/gi, '')
    .replace(/\[Illustration\]/gi, '')
    .replace(/\b[\w./-]+\.(?:jpg|jpeg|png|gif)\s*(?:\([^)]*\))?(?:\s*Full Size)?/gi, '')
    .replace(/\bFull Size\b/g, '')
  text = stripContentsPreamble(text)
  const paras = text
    .split(/\n\s*\n/)
    .map((p) => reflowParagraph(p))
    .filter((p) => p && !isJunkParagraph(p))
  while (paras.length > 1 && isAdParagraph(paras[paras.length - 1])) paras.pop()
  return paras.join('\n\n').trim()
}

export function prepareChapters(chapters: LiveChapter[]): LiveChapter[] {
  let list = chapters.map((c) => ({ ...c, body: c.body || '' }))
  if (list.length > 1) {
    const head = list[0].body.slice(0, 900)
    const n0 = chapterNumber(list[0].title)
    const n1 = chapterNumber(list[1].title)
    const frontJunk = /transcriber|project gutenberg/i.test(head)
    if (frontJunk && n0 != null && n1 != null && n0 > n1) {
      list = list.slice(1)
    } else if (n0 != null && n1 != null && n0 > n1 + 2) {
      list = [{ ...list[0], title: 'A note before the story' }, ...list.slice(1)]
    }
  }
  return list
    .map((c) => ({ ...c, title: presentChapterTitle(c.title), body: cleanChapterBody(c.body) }))
    .filter((c) => c.body.length > 0)
}

const BLURBS: Record<string, string> = {
  'a-christmas-carol': 'One bitter Christmas Eve, a miser is visited by three spirits and given a single night to change the course of his life.',
  'adventures-of-huckleberry-finn': 'A boy and a runaway sail a raft down the Mississippi, learning what freedom costs when the world insists on owning people.',
  'alices-adventures-in-wonderland': 'A curious girl follows a white rabbit underground and finds a world that keeps changing the rules.',
  anandamath: 'In famine-struck Bengal, a secret order of monks rises to defend their land, their faith, and the song that becomes a nation.',
  'anna-karenina': 'A brilliant society beauty risks everything for love, while another household quietly learns how to live.',
  'around-the-world-in-eighty-days': 'A precise Englishman bets his fortune that he can circle the globe in eighty days, and the clock never stops.',
  'crime-and-punishment': 'A penniless student commits a murder he believes he can justify, then has to live inside the consequences.',
  'don-quixote': 'An aging gentleman renames himself a knight and rides out to rescue a world that no longer believes in enchantment.',
  dracula: 'Letters, diaries, and ship logs follow a Transylvanian count to England, and the small company that resolves to stop him.',
  frankenstein: 'A young scientist gives life to a creature he cannot bear to look at, and both of them are hunted by what he began.',
  gitanjali: 'Tagore’s songs of devotion move between the temple and the roadside, asking for a life that is simpler and more awake.',
  'great-expectations': 'Pip, an orphan on the Kent marshes, is promised a fortune and has to learn which of his dreams were worth wanting.',
  'jane-eyre': 'A governess with a fierce private conscience accepts a post at Thornfield and refuses to make herself smaller to be loved.',
  'les-miserables': 'A former convict tries to become an honest man while the law, a revolution, and a hunted child keep finding him.',
  'les-misérables': 'A former convict tries to become an honest man while the law, a revolution, and a hunted child keep finding him.',
  'little-women': 'Four sisters come of age in a New England winter, making a life out of work, ambition, and the people they refuse to leave.',
  'moby-dick': 'A sailor joins Captain Ahab’s whaling voyage and discovers the hunt has become a private war against the white whale.',
  'oliver-twist': 'An orphan asks for more and is pulled from the workhouse into the streets of London, where kindness is harder to find than crime.',
  'pride-and-prejudice': 'Elizabeth Bennet and Mr. Darcy misjudge each other completely, then have to decide what remains after pride gives way.',
  'the-adventures-of-sherlock-holmes': 'From a Baker Street sitting room, Holmes and Watson follow footprints, ciphers, and the quieter motives people try to hide.',
  'the-adventures-of-tom-sawyer': 'A restless boy turns fences, caves, and a murder trial into adventures, and grows up a little in spite of himself.',
  'the-brothers-karamazov': 'Three brothers, a murdered father, and a question of faith turn a provincial town into a reckoning.',
  'the-call-of-the-wild': 'A stolen sled dog named Buck is pulled north into the Yukon, where the wilderness asks him to remember what he was.',
  'the-count-of-monte-cristo': 'Betrayed and imprisoned, Edmond Dantès returns years later with a fortune and a long memory.',
  'the-great-gatsby': 'A young man watches a glittering summer on Long Island, and the party that was only ever for one person.',
  'the-home-and-the-world': 'In a household stirred by the Swadeshi movement, a wife steps beyond the inner rooms and into a dangerous argument about love and country.',
  'the-iliad': 'In the tenth year of the Trojan War, Achilles’ rage decides who will live to see the city fall.',
  'the-jungle-book': 'Mowgli is raised by wolves in the Seeonee hills, between the law of the pack and the world of men.',
  'the-odyssey': 'After Troy, Odysseus spends ten years trying to get home, while his house fills with men who hope he never will.',
  'the-picture-of-dorian-gray': 'A beautiful young man wishes his portrait would age instead of him, and the canvas keeps every secret he will not.',
  'the-scarlet-letter': 'In a strict Puritan town, Hester Prynne wears a red letter and raises a child the community would rather not name.',
  'the-secret-garden': 'A sour, lonely girl finds a locked garden, and the work of bringing it back changes everyone in the house.',
  'the-story-of-my-experiments-with-truth': 'Gandhi’s own account of how a shy student tested truth, diet, courage, and nonviolence until they became a way of living.',
  'the-strange-case-of-dr-jekyll-and-mr-hyde': 'A respected doctor and a violent stranger share a door, a will, and a secret London cannot quite believe.',
  'the-time-machine': 'A Victorian inventor dines with his friends, then returns from a future in which humanity has split in two.',
  'the-wonderful-wizard-of-oz': 'A cyclone carries Dorothy and her dog to Oz, where the road of yellow brick is only the beginning of the way home.',
  'treasure-island': 'Jim Hawkins finds a map in a dead sailor’s chest, and a one-legged cook who intends to reach the island first.',
  'twenty-thousand-leagues-under-the-seas': 'Professor Aronnax is taken aboard the Nautilus and sees an ocean no surface ship was meant to enter.',
  'wuthering-heights': 'On the Yorkshire moors, Catherine and Heathcliff’s attachment outlasts manners, marriage, and the houses that tried to contain it.',
}

export function presentDescription(book: { slug: string; description: string }): string {
  const custom = BLURBS[book.slug]
  if (custom) return custom
  return (book.description || '').trim()
}
