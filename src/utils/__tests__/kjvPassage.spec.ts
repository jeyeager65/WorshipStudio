import { describe, expect, it } from 'vitest'
import { resolveKjv } from '@/utils/kjvPassage'

describe('resolveKjv', () => {
  it('returns only the verses a reference names', async () => {
    const passage = await resolveKjv('Psalm 118:1, 24-26, 29', 'KJV')
    expect(passage.reference).toBe('Psalm 118:1, 24-26, 29')
    expect(passage.verses.map((v) => v.number)).toEqual([1, 24, 25, 26, 29])
  })

  it('keeps chapters in reading order', async () => {
    const passage = await resolveKjv('John 3:35-4:2', 'KJV')
    expect(passage.verses.map((v) => v.number)).toEqual([35, 36, 1, 2])
  })

  it('rejects an invalid reference', async () => {
    await expect(resolveKjv('Not A Book 1:1', 'KJV')).rejects.toThrow(/isn't a valid/)
  })
})
