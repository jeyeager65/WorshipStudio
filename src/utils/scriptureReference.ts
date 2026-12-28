import bibleBooksData from '@/data/bibleBooks.json'
import type { BibleBookRef, ScriptureReference } from '@/models/scripture'

export const bibleBooks = bibleBooksData as BibleBookRef[]

// Common alternate spellings that don't match a book's canonical name or abbreviation.
const BOOK_ALIASES: Record<string, string> = {
  psalms: 'Psalm',
  revelations: 'Revelation',
  'song of songs': 'Song of Solomon',
  canticles: 'Song of Solomon',
}

function normalize(text: string): string {
  return text.trim().toLowerCase().replace(/\./g, '')
}

export function findBook(name: string): BibleBookRef | undefined {
  const normalized = normalize(name)
  if (!normalized) return undefined
  const aliased = BOOK_ALIASES[normalized]
  return bibleBooks.find(
    (b) =>
      normalize(b.name) === normalized ||
      normalize(b.abbr) === normalized ||
      (aliased && b.name === aliased),
  )
}

export function getBookNames(): string[] {
  return bibleBooks.map((b) => b.name)
}

export function getChapterCount(bookName: string): number {
  return findBook(bookName)?.chapters.length ?? 0
}

export function getVerseCount(bookName: string, chapter: number): number {
  const book = findBook(bookName)
  return book?.chapters[chapter - 1] ?? 0
}

function isValidChapterVerse(book: BibleBookRef, chapter: number, verse: number): boolean {
  const verseCount = book.chapters[chapter - 1]
  return verseCount !== undefined && verse >= 1 && verse <= verseCount
}

/**
 * Validates a reference's book/chapter/verse against the reference table (spec section 1)
 * — used both for "Type a reference" free-text validation and "Choose fields" cascading
 * dropdown population, so an invalid reference is never selectable either way.
 */
export function isValidReference(ref: ScriptureReference): boolean {
  const book = findBook(ref.book)
  if (!book) return false
  if (!isValidChapterVerse(book, ref.startChapter, ref.startVerse)) return false
  if (!isValidChapterVerse(book, ref.endChapter, ref.endVerse)) return false
  if (ref.endChapter < ref.startChapter) return false
  if (ref.endChapter === ref.startChapter && ref.endVerse < ref.startVerse) return false
  return true
}

/** Validates every range of a parsed reference, and that they run forward without overlapping —
 *  a page's verse label and chapter are worked out by walking the ranges in order. */
export function areValidReferences(refs: ScriptureReference[]): boolean {
  return (
    refs.length > 0 &&
    refs.every(isValidReference) &&
    refs.every((ref, i) => {
      const previous = refs[i - 1]
      if (!previous) return true
      return ref.startChapter === previous.endChapter
        ? ref.startVerse > previous.endVerse
        : ref.startChapter > previous.endChapter
    })
  )
}

// The book name is everything before the first chapter number that's followed only by numbers and
// separators, so it naturally handles multi-word and numbered-prefix book names ("1 Corinthians",
// "Song of Solomon") without a fixed list.
const REFERENCE_PATTERN = /^(.+?)\s+(\d[\d\s:,;-]*)$/

// One comma- or semicolon-separated part: "V", "C:V", "V-V2", "C:V-V2", "C:V-C2:V2", "C-C2:V2".
const CLAUSE_PATTERN = /^(?:(\d+)\s*:\s*)?(\d+)(?:\s*-\s*(?:(\d+)\s*:\s*)?(\d+))?$/

/**
 * Parses a free-text reference (spec section 2, "Type a reference" mode) into the verse ranges it
 * names, all in one book: "John 3:16-4:2" is one range, "Psalm 118:1, 24-26, 29" is three.
 * Returns undefined if the text doesn't look like a reference at all, or refers to an unknown
 * book — callers should distinguish that from a structurally-valid-but-out-of-range reference via
 * areValidReferences.
 *
 * A number with no chapter of its own is a chapter at the start and after a semicolon ("Isaiah
 * 46-47", "John 3:16; 4"). After a comma it's whatever the part before it was: a verse in the
 * same chapter ("John 3:16, 18") or another chapter ("Psalm 1, 3").
 *
 * Matches the desktop backend's parser exactly (parse_references in
 * src-tauri/src/domain/scripture.rs).
 */
export function parseReferences(text: string): ScriptureReference[] | undefined {
  const match = REFERENCE_PATTERN.exec(text.replace(/[–—]/g, '-').trim())
  if (!match) return undefined
  const book = findBook(match[1]!)
  if (!book) return undefined
  const lastVerse = (chapter: number) => book.chapters[chapter - 1] ?? 1

  const refs: ScriptureReference[] = []
  for (const group of match[2]!.split(';')) {
    // The chapter a bare number is a verse of; undefined while bare numbers are chapters.
    let verseChapter: number | undefined
    for (const clauseText of group.split(',')) {
      const clause = CLAUSE_PATTERN.exec(clauseText.trim())
      if (!clause) return undefined
      const chapter = clause[1] ? Number(clause[1]) : verseChapter
      const start = Number(clause[2])
      const startChapter = chapter ?? start
      const startVerse = chapter === undefined ? 1 : start

      let endChapter = startChapter
      let endVerse = chapter === undefined ? lastVerse(startChapter) : startVerse
      if (clause[3]) {
        endChapter = Number(clause[3])
        endVerse = Number(clause[4])
      } else if (clause[4]) {
        const end = Number(clause[4])
        if (chapter === undefined) endChapter = end
        endVerse = chapter === undefined ? lastVerse(end) : end
      }
      if (chapter !== undefined || clause[3]) verseChapter = endChapter
      refs.push({ book: book.name, startChapter, startVerse, endChapter, endVerse })
    }
  }
  return refs
}

/** Where a range starts at an earlier verse of the chapter the one before it ended in. */
function findBackwardVerse(refs: ScriptureReference[]): number {
  return refs.findIndex((ref, i) => {
    const previous = refs[i - 1]
    return (
      !!previous && ref.startChapter === previous.endChapter && ref.startVerse < previous.endVerse
    )
  })
}

/**
 * What to tell someone whose reference was refused because a number after a comma was meant as a
 * chapter: "John 3:16-17, 4-5:3" reads the 4 as verse 4. Undefined unless semicolons are all it
 * takes to make the reference valid — it's never corrected silently, since in "John 3:2, 4" the
 * same comma does mean a verse.
 */
export function suggestSemicolon(text: string): string | undefined {
  let suggestion = text.trim()
  let problem: string | undefined
  for (;;) {
    const refs = parseReferences(suggestion)
    if (!refs) return undefined
    if (areValidReferences(refs)) {
      return problem && `${problem}, use a semicolon: ${suggestion}`
    }
    const index = findBackwardVerse(refs)
    if (index === -1) return undefined
    const verse = refs[index]!.startVerse
    problem ??= `Verse ${verse} comes before verse ${refs[index - 1]!.endVerse}. For chapter ${verse}`

    // One separator between each pair of ranges, so the range's own is the one before it.
    const separator = [...suggestion.matchAll(/[,;]/g)][index - 1]!
    if (separator[0] === ';') return undefined
    suggestion = `${suggestion.slice(0, separator.index)};${suggestion.slice(separator.index + 1)}`
  }
}

export interface VersePosition {
  chapter: number
  /** Which of the reference's ranges the verse belongs to. */
  range: number
}

/**
 * Where each of a resolved passage's verses sits in the reference it came from — the verses carry
 * only their own number. Walks the reference's verses in order, taking the next one with each
 * number, so a verse some translations leave out is simply passed over. A number the reference
 * doesn't have stays with the verse before it.
 */
export function locateVerses(refs: ScriptureReference[], numbers: number[]): VersePosition[] {
  const expected = refs.flatMap((ref, range) => {
    const verses: (VersePosition & { number: number })[] = []
    for (let chapter = ref.startChapter; chapter <= ref.endChapter; chapter++) {
      const from = chapter === ref.startChapter ? ref.startVerse : 1
      const to = chapter === ref.endChapter ? ref.endVerse : getVerseCount(ref.book, chapter)
      for (let number = from; number <= to; number++) verses.push({ chapter, range, number })
    }
    return verses
  })
  let next = 0
  let last: VersePosition = { chapter: refs[0]?.startChapter ?? 1, range: 0 }
  return numbers.map((number) => {
    const found = expected.findIndex((verse, i) => i >= next && verse.number === number)
    if (found !== -1) {
      next = found + 1
      last = { chapter: expected[found]!.chapter, range: expected[found]!.range }
    }
    return last
  })
}

export interface WayfindingBook {
  name: string
  /** Signed distance in books from the current one: 0 = current, negative = before, positive = after. */
  distance: number
}

/**
 * The ordered run of books surrounding `bookName`, `radius` in each direction — for
 * reference-only mode's "wayfinding" live-slide visual (spec section 1), which mirrors the
 * physical experience of flipping through a Bible and seeing nearby book names. Always one
 * book per fade level regardless of length, so this is purely positional in the canonical
 * 66-book order, not a verse/page-count-weighted distance.
 */
export function getWayfindingBooks(bookName: string, radius = 2): WayfindingBook[] {
  const names = getBookNames()
  const currentIndex = names.findIndex((name) => name === findBook(bookName)?.name)
  if (currentIndex === -1) return []

  const books: WayfindingBook[] = []
  for (let distance = -radius; distance <= radius; distance++) {
    const index = currentIndex + distance
    if (index < 0 || index >= names.length) continue
    books.push({ name: names[index]!, distance })
  }
  return books
}

function totalVerses(book: BibleBookRef): number {
  return book.chapters.reduce((sum, count) => sum + count, 0)
}

// bibleBooks.json is the canonical 66-book order with no testament field of its own — Malachi
// (index 38) is the last Old Testament book and Matthew (index 39) the first New Testament one.
// Its chapters arrays (verse count per chapter, already used for reference validation above)
// double as a length proxy for the wayfinding progress bar below, without needing the full
// bundled KJV text.
const OLD_TESTAMENT_BOOK_COUNT = 39
const TOTAL_OT_VERSES = bibleBooks
  .slice(0, OLD_TESTAMENT_BOOK_COUNT)
  .reduce((sum, b) => sum + totalVerses(b), 0)
const TOTAL_BIBLE_VERSES = bibleBooks.reduce((sum, b) => sum + totalVerses(b), 0)

/** Fraction of the whole Bible (by KJV verse count) that falls at the end of the Old Testament —
 *  the OT/NT split point for the wayfinding progress bar (see getBibleProgress). */
export const OLD_TESTAMENT_FRACTION = TOTAL_OT_VERSES / TOTAL_BIBLE_VERSES

/** How far into the whole Bible (0-1, by cumulative KJV verse count) a reference's starting
 *  point falls — Genesis near 0, Revelation at 1 — mirroring the physical feel of flipping open
 *  a Bible near the front or the back. Used for the wayfinding display's progress bar. */
export function getBibleProgress(ref: ScriptureReference): number | undefined {
  const book = findBook(ref.book)
  if (!book) return undefined
  const index = bibleBooks.findIndex((b) => b.name === book.name)
  const versesBeforeBook = bibleBooks.slice(0, index).reduce((sum, b) => sum + totalVerses(b), 0)
  const versesBeforeChapter = book.chapters
    .slice(0, ref.startChapter - 1)
    .reduce((sum, c) => sum + c, 0)
  return (versesBeforeBook + versesBeforeChapter + ref.startVerse) / TOTAL_BIBLE_VERSES
}

/** The part of a range after its chapter: "16", "16-17", "16-4:2". */
function formatVerses(ref: ScriptureReference): string {
  if (ref.startChapter !== ref.endChapter) {
    return `${ref.startVerse}-${ref.endChapter}:${ref.endVerse}`
  }
  return ref.startVerse === ref.endVerse ? `${ref.startVerse}` : `${ref.startVerse}-${ref.endVerse}`
}

/** One range without its book: "46-47" (whole chapters), "3:16-17", "3:16-4:2". */
function formatRange(ref: ScriptureReference): string {
  const wholeChapters =
    ref.startVerse === 1 && ref.endVerse === getVerseCount(ref.book, ref.endChapter)
  if (!wholeChapters) return `${ref.startChapter}:${formatVerses(ref)}`
  return ref.startChapter === ref.endChapter
    ? `${ref.startChapter}`
    : `${ref.startChapter}-${ref.endChapter}`
}

/** The canonical text for a parsed reference — "Genesis 1:1, 26-27; 2:15-17" — which parses back
 *  to the same ranges. */
export function formatReferences(refs: ScriptureReference[]): string {
  return refs
    .map((ref, i) => {
      const previous = refs[i - 1]
      if (!previous) return `${ref.book} ${formatRange(ref)}`
      return ref.startChapter === previous.endChapter
        ? `, ${formatVerses(ref)}`
        : `; ${formatRange(ref)}`
    })
    .join('')
}

/** The part of a reference that falls in the given chapters: chapter 4 of "John 3:16-17; 4; 5:3"
 *  is "John 4", and of "John 3:16-4:2" is "John 4:1-2". */
export function clipToChapters(
  refs: ScriptureReference[],
  firstChapter: number,
  lastChapter: number,
): ScriptureReference[] {
  return refs
    .filter((ref) => ref.startChapter <= lastChapter && ref.endChapter >= firstChapter)
    .map((ref) => {
      const startsBefore = ref.startChapter < firstChapter
      const endsAfter = ref.endChapter > lastChapter
      return {
        book: ref.book,
        startChapter: startsBefore ? firstChapter : ref.startChapter,
        startVerse: startsBefore ? 1 : ref.startVerse,
        endChapter: endsAfter ? lastChapter : ref.endChapter,
        endVerse: endsAfter ? getVerseCount(ref.book, lastChapter) : ref.endVerse,
      }
    })
}
