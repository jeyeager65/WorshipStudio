import { wrapLineAtPunctuation } from '@/utils/textAutoFit'

/** The part of a slide its lyrics can fill, and the largest size they may be. */
export interface LyricBox {
  widthPx: number
  heightPx: number
  maxPx: number
  /** Text above this reads well enough that nothing needs pointing out. */
  smallPx: number
}

/** Width of `text` set at `sizePx`. Injected, since jsdom has no real text measurement. */
export type MeasureText = (text: string, sizePx: number) => number

// Matches .slide-text's line-height and the hard floor in SlideContentRenderer.vue.
const LINE_HEIGHT_RATIO = 1.3
const FLOOR_PX = 12

// How much bigger the text could be before splitting a line is worth suggesting.
const WORTH_SPLITTING_RATIO = 1.25

function largestSize(maxPx: number, fits: (sizePx: number) => boolean): number {
  let lo = FLOOR_PX
  let hi = Math.floor(maxPx)
  let best = FLOOR_PX
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (fits(mid)) {
      best = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
}

function wrapAtWords(row: string, widthPx: number, measure: (text: string) => number): string[] {
  const rows: string[] = []
  let current = ''
  for (const word of row.split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word
    if (current && measure(candidate) > widthPx) {
      rows.push(current)
      current = word
    } else {
      current = candidate
    }
  }
  if (current) rows.push(current)
  return rows
}

/**
 * The lines that keep a lyric block much smaller than it could be. A song line only breaks at
 * punctuation (see wrapLineAtPunctuation), so one long line without any has to fit across the
 * screen whole, and every other line shrinks with it. Splitting these lines is what helps.
 *
 * A block that's small only because it has a lot of lines returns nothing: splitting a line there
 * would add a row and make it smaller still.
 */
export function linesHoldingBackSize(
  text: string,
  box: LyricBox,
  measureText: MeasureText,
): string[] {
  const lines = text.split('\n')
  const rowsAt = (line: string, sizePx: number) =>
    line ? wrapLineAtPunctuation(line, box.widthPx, (t) => measureText(t, sizePx)) : ['']
  const isWideEnoughFor = (row: string, sizePx: number) => measureText(row, sizePx) <= box.widthPx

  // The size the block would reach if a line could be split anywhere between words.
  const possiblePx = largestSize(box.maxPx, (sizePx) => {
    const rows = lines.flatMap((line) =>
      rowsAt(line, sizePx).flatMap((row) =>
        isWideEnoughFor(row, sizePx)
          ? [row]
          : wrapAtWords(row, box.widthPx, (t) => measureText(t, sizePx)),
      ),
    )
    return (
      rows.length * sizePx * LINE_HEIGHT_RATIO <= box.heightPx &&
      rows.every((row) => isWideEnoughFor(row, sizePx))
    )
  })

  const heldBack = lines.filter((line) => {
    if (!line.trim()) return false
    const linePx = largestSize(box.maxPx, (sizePx) =>
      rowsAt(line, sizePx).every((row) => isWideEnoughFor(row, sizePx)),
    )
    return linePx <= box.smallPx && linePx * WORTH_SPLITTING_RATIO <= possiblePx
  })
  return [...new Set(heldBack.map((line) => line.trim()))]
}
