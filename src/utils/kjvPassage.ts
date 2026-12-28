import type { ScripturePassage } from '@/adapters/types'
import { loadKjv } from '@/adapters/mock/scriptureFixtures'
import { areValidReferences, formatReferences, parseReferences } from '@/utils/scriptureReference'

/** Resolves against the bundled KJV text — the same lookup for the demo, web and tablet adapters
 *  (the desktop app's is domain::scripture::resolve). */
export async function resolveKjv(
  referenceText: string,
  translation: string,
): Promise<ScripturePassage> {
  const refs = parseReferences(referenceText)
  if (!refs || !areValidReferences(refs)) {
    throw new Error(`"${referenceText}" isn't a valid scripture reference.`)
  }

  const kjv = await loadKjv()
  const verses: ScripturePassage['verses'] = []
  for (const ref of refs) {
    for (let chapter = ref.startChapter; chapter <= ref.endChapter; chapter++) {
      const verseFrom = chapter === ref.startChapter ? ref.startVerse : 1
      const verseTo = chapter === ref.endChapter ? ref.endVerse : Number.MAX_SAFE_INTEGER
      for (const [verseNumber, text] of Object.entries(kjv[ref.book]?.[chapter] ?? {})) {
        const number = Number(verseNumber)
        if (number >= verseFrom && number <= verseTo) verses.push({ number, text })
      }
    }
  }
  if (verses.length === 0) {
    // Every reference is validated against the same chapter/verse-count table this dataset was
    // checked against when it was built, so this shouldn't happen.
    throw new Error(`No KJV text found for ${formatReferences(refs)}.`)
  }
  return { reference: formatReferences(refs), translation, verses }
}
