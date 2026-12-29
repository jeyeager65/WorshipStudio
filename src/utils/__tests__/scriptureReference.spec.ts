import { describe, expect, it } from 'vitest'
import {
  areValidReferences,
  findBook,
  formatReferences,
  getBibleProgress,
  getChapterCount,
  getVerseCount,
  getWayfindingBooks,
  isValidReference,
  locateVerses,
  OLD_TESTAMENT_FRACTION,
  parseReferences,
  suggestSemicolon,
} from '@/utils/scriptureReference'
import type { ScriptureReference } from '@/models/scripture'

/** The one range of a reference that has just one. */
function parseReference(text: string): ScriptureReference | undefined {
  const refs = parseReferences(text)
  if (refs) expect(refs).toHaveLength(1)
  return refs?.[0]
}
const formatReference = (ref: ScriptureReference) => formatReferences([ref])

/** "118:24-118:26" for each range, to keep expectations readable. */
const ranges = (text: string) =>
  parseReferences(text)?.map(
    (ref) => `${ref.startChapter}:${ref.startVerse}-${ref.endChapter}:${ref.endVerse}`,
  )

describe('findBook', () => {
  it('matches by canonical name, case-insensitively', () => {
    expect(findBook('john')?.name).toBe('John')
  })

  it('matches by abbreviation', () => {
    expect(findBook('Gen')?.name).toBe('Genesis')
  })

  it('matches numbered books', () => {
    expect(findBook('1 Corinthians')?.name).toBe('1 Corinthians')
  })

  it('matches common aliases', () => {
    expect(findBook('Psalms')?.name).toBe('Psalm')
    expect(findBook('Revelations')?.name).toBe('Revelation')
  })

  it('returns undefined for an unknown book', () => {
    expect(findBook('Not A Book')).toBeUndefined()
  })
})

describe('getChapterCount / getVerseCount', () => {
  it('reports the correct chapter count', () => {
    expect(getChapterCount('Psalm')).toBe(150)
    expect(getChapterCount('Jude')).toBe(1)
  })

  it('reports the correct verse count for a chapter', () => {
    expect(getVerseCount('John', 3)).toBe(36)
    expect(getVerseCount('Genesis', 1)).toBe(31)
  })
})

describe('parseReference', () => {
  it('parses a single verse', () => {
    expect(parseReference('John 3:16')).toEqual({
      book: 'John',
      startChapter: 3,
      startVerse: 16,
      endChapter: 3,
      endVerse: 16,
    })
  })

  it('parses a verse range within one chapter', () => {
    expect(parseReference('John 3:16-17')).toEqual({
      book: 'John',
      startChapter: 3,
      startVerse: 16,
      endChapter: 3,
      endVerse: 17,
    })
  })

  it('parses a range crossing chapters', () => {
    expect(parseReference('John 3:16-4:2')).toEqual({
      book: 'John',
      startChapter: 3,
      startVerse: 16,
      endChapter: 4,
      endVerse: 2,
    })
  })

  it('parses a whole-chapter reference with no verse given', () => {
    expect(parseReference('Psalm 23')).toEqual({
      book: 'Psalm',
      startChapter: 23,
      startVerse: 1,
      endChapter: 23,
      endVerse: 6,
    })
  })

  it('parses a multi-word numbered book name', () => {
    expect(parseReference('1 Corinthians 13:4-7')).toEqual({
      book: '1 Corinthians',
      startChapter: 13,
      startVerse: 4,
      endChapter: 13,
      endVerse: 7,
    })
  })

  it('returns undefined for an unrecognized book', () => {
    expect(parseReference('Not A Book 1:1')).toBeUndefined()
  })

  it('returns undefined for text with no chapter/verse numbers', () => {
    expect(parseReference('John')).toBeUndefined()
  })
})

describe('isValidReference', () => {
  it('accepts a reference within bounds', () => {
    expect(
      isValidReference({
        book: 'John',
        startChapter: 3,
        startVerse: 16,
        endChapter: 3,
        endVerse: 17,
      }),
    ).toBe(true)
  })

  it('rejects a verse beyond the chapter length', () => {
    expect(
      isValidReference({
        book: 'John',
        startChapter: 3,
        startVerse: 1,
        endChapter: 3,
        endVerse: 999,
      }),
    ).toBe(false)
  })

  it('rejects a chapter beyond the book length', () => {
    expect(
      isValidReference({
        book: 'Jude',
        startChapter: 2,
        startVerse: 1,
        endChapter: 2,
        endVerse: 1,
      }),
    ).toBe(false)
  })

  it('rejects an end that comes before the start', () => {
    expect(
      isValidReference({
        book: 'John',
        startChapter: 3,
        startVerse: 20,
        endChapter: 3,
        endVerse: 16,
      }),
    ).toBe(false)
  })

  it('rejects an unknown book', () => {
    expect(
      isValidReference({
        book: 'Not A Book',
        startChapter: 1,
        startVerse: 1,
        endChapter: 1,
        endVerse: 1,
      }),
    ).toBe(false)
  })
})

describe('getWayfindingBooks', () => {
  it('returns the current book at distance 0, flanked by neighbors within the radius', () => {
    const books = getWayfindingBooks('John', 2)
    expect(books.map((b) => [b.name, b.distance])).toEqual([
      ['Mark', -2],
      ['Luke', -1],
      ['John', 0],
      ['Acts', 1],
      ['Romans', 2],
    ])
  })

  it('matches by alias/abbreviation like findBook does', () => {
    expect(getWayfindingBooks('Gen', 1).find((b) => b.distance === 0)?.name).toBe('Genesis')
  })

  it('truncates rather than wrapping at the start of the canon', () => {
    const books = getWayfindingBooks('Genesis', 2)
    expect(books.map((b) => b.name)).toEqual(['Genesis', 'Exodus', 'Leviticus'])
  })

  it('truncates rather than wrapping at the end of the canon', () => {
    const books = getWayfindingBooks('Revelation', 2)
    expect(books.map((b) => b.name)).toEqual(['3 John', 'Jude', 'Revelation'])
  })

  it('returns an empty list for an unknown book', () => {
    expect(getWayfindingBooks('Not A Book')).toEqual([])
  })
})

describe('getBibleProgress', () => {
  it('places Genesis 1:1 near the very start', () => {
    const progress = getBibleProgress({
      book: 'Genesis',
      startChapter: 1,
      startVerse: 1,
      endChapter: 1,
      endVerse: 1,
    })
    expect(progress).toBeCloseTo(0, 3)
  })

  it('places the last verse of Malachi exactly at the Old Testament fraction', () => {
    const progress = getBibleProgress({
      book: 'Malachi',
      startChapter: 4,
      startVerse: 6,
      endChapter: 4,
      endVerse: 6,
    })
    expect(progress).toBeCloseTo(OLD_TESTAMENT_FRACTION, 10)
  })

  it('places the last verse of Revelation at exactly 1', () => {
    const progress = getBibleProgress({
      book: 'Revelation',
      startChapter: 22,
      startVerse: 21,
      endChapter: 22,
      endVerse: 21,
    })
    expect(progress).toBeCloseTo(1, 10)
  })

  it('returns undefined for an unknown book', () => {
    expect(
      getBibleProgress({
        book: 'Not A Book',
        startChapter: 1,
        startVerse: 1,
        endChapter: 1,
        endVerse: 1,
      }),
    ).toBeUndefined()
  })
})

describe('formatReference', () => {
  it('formats a single verse', () => {
    expect(
      formatReference({
        book: 'John',
        startChapter: 3,
        startVerse: 16,
        endChapter: 3,
        endVerse: 16,
      }),
    ).toBe('John 3:16')
  })

  it('formats a range within one chapter', () => {
    expect(
      formatReference({
        book: 'John',
        startChapter: 3,
        startVerse: 16,
        endChapter: 3,
        endVerse: 17,
      }),
    ).toBe('John 3:16-17')
  })

  it('formats a range crossing chapters', () => {
    expect(
      formatReference({
        book: 'John',
        startChapter: 3,
        startVerse: 16,
        endChapter: 4,
        endVerse: 2,
      }),
    ).toBe('John 3:16-4:2')
  })

  it('formats a whole chapter without a verse range', () => {
    expect(
      formatReference({
        book: 'Psalm',
        startChapter: 23,
        startVerse: 1,
        endChapter: 23,
        endVerse: 6,
      }),
    ).toBe('Psalm 23')
  })
})

describe('references with several ranges', () => {
  it('parses ranges of whole chapters', () => {
    expect(ranges('Isaiah 46-47')).toEqual(['46:1-47:15'])
    expect(ranges('Isaiah 39-40:11')).toEqual(['39:1-40:11'])
  })

  it('parses skipped verses and chapters', () => {
    expect(ranges('Psalm 118:1, 24-26, 29')).toEqual([
      '118:1-118:1',
      '118:24-118:26',
      '118:29-118:29',
    ])
    expect(ranges('Genesis 1:1, 26-27; 2:15-17')).toEqual(['1:1-1:1', '1:26-1:27', '2:15-2:17'])
    expect(ranges('Psalm 1, 3')).toEqual(['1:1-1:6', '3:1-3:8'])
  })

  it('rejects unfinished or backward references', () => {
    expect(parseReferences('John 3:16,')).toBeUndefined()
    expect(parseReferences('John 3:')).toBeUndefined()
    for (const text of ['Psalm 118:24, 1', 'John 3:16-18, 17', 'Isaiah 47-46', 'Isaiah 0']) {
      expect(areValidReferences(parseReferences(text)!), text).toBe(false)
    }
    expect(areValidReferences(parseReferences('Psalm 118:1, 24-26, 29')!)).toBe(true)
  })

  // Same cases as the Rust parser's own test — the two have to agree.
  it.each([
    ['psalms 118:1,24–26,29', 'Psalm 118:1, 24-26, 29'],
    ['Genesis 1:1, 1:26-27; 2:15-17', 'Genesis 1:1, 26-27; 2:15-17'],
    ['Isaiah 46:1-47:15', 'Isaiah 46-47'],
    ['Isaiah 39-40:11, 13', 'Isaiah 39:1-40:11, 13'],
    ['Psalm 1, 3', 'Psalm 1; 3'],
    ['John 3:16, 18-4:2; 5', 'John 3:16, 18-4:2; 5'],
  ])('formats %s as %s, which parses back the same', (typed, canonical) => {
    const refs = parseReferences(typed)!
    expect(formatReferences(refs)).toBe(canonical)
    expect(parseReferences(canonical)).toEqual(refs)
  })
})

describe('locateVerses', () => {
  const locate = (text: string, numbers: number[]) =>
    locateVerses(parseReferences(text)!, numbers).map(({ chapter, range }) => [chapter, range])

  it('finds the chapter even when the verse numbers never go back down', () => {
    expect(locate('Genesis 1:1; 2:15', [1, 15])).toEqual([
      [1, 0],
      [2, 1],
    ])
  })

  it('passes over a verse the translation leaves out', () => {
    expect(locate('Matthew 17:20-22', [20, 22])).toEqual([
      [17, 0],
      [17, 0],
    ])
  })
})

describe('suggestSemicolon', () => {
  it.each([
    [
      'John 3:16-17, 4-5:3',
      'Verse 4 comes before verse 17. For chapter 4, use a semicolon: John 3:16-17; 4-5:3',
    ],
    [
      'John 3:16-17, 4, 5:3',
      'Verse 4 comes before verse 17. For chapter 4, use a semicolon: John 3:16-17; 4, 5:3',
    ],
  ])('explains %s', (typed, message) => {
    expect(suggestSemicolon(typed)).toBe(message)
  })

  it.each([
    ['a valid reference', 'John 3:2, 4'],
    ['an unfinished one', 'John 3:16,'],
    ['one a semicolon would not fix', 'Psalm 118:24, 1'],
    ['a chapter the book does not have', 'John 3:36, 30'],
    ['a chapter that goes backward itself', 'John 5:3; 4'],
  ])('says nothing about %s', (_, typed) => {
    expect(suggestSemicolon(typed)).toBeUndefined()
  })
})
