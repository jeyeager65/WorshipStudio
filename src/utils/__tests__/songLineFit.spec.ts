import { describe, expect, it } from 'vitest'
import { linesHoldingBackSize } from '@/utils/songLineFit'

// Every character is 0.6 of the font size wide, close to a real sans face, so the sizes below come
// out near what a slide would use.
const measure = (text: string, sizePx: number) => text.length * sizePx * 0.6
const box = { widthPx: 1728, heightPx: 850, maxPx: 120, smallPx: 65 }

const longLine = 'but the deepest stroke that pierced him was the stroke that Justice gave.'
const verse = [
  'Tell me, ye who hear him groaning, was there ever grief like his?',
  "Friends thro' fear his cause disowning, foes insulting his distress;",
  'many hands were raised to wound him, none would interpose to save;',
]

describe('linesHoldingBackSize', () => {
  it('names the long line with nowhere to break', () => {
    expect(linesHoldingBackSize([...verse, longLine].join('\n'), box, measure)).toEqual([longLine])
  })

  it('has nothing to say once that line is split', () => {
    const split = longLine.replace('him was', 'him\nwas')
    expect(linesHoldingBackSize([...verse, split].join('\n'), box, measure)).toEqual([])
  })

  it('has nothing to say when a comma lets the line break', () => {
    const withComma = longLine.replace('him was', 'him, was')
    expect(linesHoldingBackSize([...verse, withComma].join('\n'), box, measure)).toEqual([])
  })

  it('leaves alone a block that is small because it has a lot of lines', () => {
    const text = Array.from({ length: 16 }, () => 'A line short enough to fit').join('\n')
    expect(linesHoldingBackSize(text, box, measure)).toEqual([])
  })

  it('leaves alone a line that could be bigger but already reads well', () => {
    const line = 'I will stand on every promise of Your word'
    expect(linesHoldingBackSize(line, box, measure)).toEqual([])
  })

  it('names a repeated line once', () => {
    expect(linesHoldingBackSize([longLine, longLine].join('\n'), box, measure)).toEqual([longLine])
  })

  it('handles empty lyrics', () => {
    expect(linesHoldingBackSize('', box, measure)).toEqual([])
  })
})
