import { describe, expect, it } from 'vitest'
import { normalizePageNumber, pageNumberLabel, referenceWithPage } from '@/utils/pageNumber'

describe('normalizePageNumber', () => {
  it.each([
    ['611', '611'],
    [' 611 ', '611'],
    ['610 – 611', '610-611'],
    ['(p. 611)', '611'],
    ['(p.894)', '894'],
    ['p611', '611'],
    ['pp. 610-611', '610-611'],
    ['Page 12', '12'],
    ['xii', 'xii'],
  ])('stores %j as %j', (typed, stored) => {
    expect(normalizePageNumber(typed)).toBe(stored)
  })

  it('stores nothing for a blank box', () => {
    expect(normalizePageNumber('  ')).toBeUndefined()
    expect(normalizePageNumber(null)).toBeUndefined()
  })
})

describe('page number display', () => {
  it('prints after a reference', () => {
    expect(referenceWithPage('Isaiah 50:4-11', '611')).toBe('Isaiah 50:4-11 (p. 611)')
    expect(referenceWithPage('Isaiah 50:4-11', undefined)).toBe('Isaiah 50:4-11')
  })

  it('says Page or Pages on screen', () => {
    expect(pageNumberLabel('611')).toBe('Page 611')
    expect(pageNumberLabel('610-611')).toBe('Pages 610-611')
    expect(pageNumberLabel(undefined)).toBeUndefined()
  })
})
