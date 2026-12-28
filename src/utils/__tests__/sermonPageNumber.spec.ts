import { describe, expect, it } from 'vitest'
import { applySermonEdit, findSermonItem, sermonMainPassage } from '@/utils/sermonInfo'
import type { Service } from '@/models/service'

const service = (pageNumber?: string) =>
  ({
    items: [
      {
        id: 's',
        type: 'sermon',
        mainPassageId: 'p',
        outline: [],
        passages: [
          {
            id: 'p',
            reference: 'Isaiah 50:4',
            translation: 'ESV',
            displayMode: 'full',
            pageNumber,
          },
        ],
      },
    ],
  }) as unknown as Service

const edit = (target: Service, input: { passageReference: string; pageNumber?: string }) => {
  applySermonEdit(target, { title: '', preacherId: undefined, ...input }, undefined, 'KJV')
  const sermon = findSermonItem(target)!
  return sermonMainPassage(sermon)
}

describe("applySermonEdit and the main passage's page number", () => {
  it('sets, changes and clears it from a screen that shows it', () => {
    expect(edit(service(), { passageReference: 'Isaiah 50:4', pageNumber: '611' })).toMatchObject({
      pageNumber: '611',
    })
    const cleared = edit(service('611'), { passageReference: 'John 3', pageNumber: undefined })
    expect(cleared?.pageNumber).toBeUndefined()
  })

  it("leaves it alone for a screen that doesn't show it", () => {
    expect(edit(service('611'), { passageReference: 'Isaiah 50:4-11' })?.pageNumber).toBe('611')
  })

  it('is safe with no passage at all', () => {
    expect(edit(service('611'), { passageReference: '', pageNumber: '611' })).toBeUndefined()
  })
})
