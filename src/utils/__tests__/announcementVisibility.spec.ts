import { describe, expect, it } from 'vitest'
import {
  announcementPlacement,
  isEventDated,
  laterSundays,
  splitForBulletin,
  withoutBlankFields,
} from '@/utils/announcementVisibility'
import type { Announcement } from '@/models/announcement'

function base(overrides: Partial<Announcement> = {}): Announcement {
  return {
    id: 'ann-1',
    text: 'Test announcement',
    updatedAt: '',
    updatedByDevice: '',
    ...overrides,
  }
}

describe('announcementPlacement', () => {
  it('drops an event once its date has passed', () => {
    const a = base({ eventDate: '2026-06-07' })
    expect(announcementPlacement(a, '2026-06-06')).toBe('on')
    expect(announcementPlacement(a, '2026-06-07')).toBe('on')
    expect(announcementPlacement(a, '2026-06-08')).toBe('past')
  })

  it('keeps a multi-day event on through its last day', () => {
    const a = base({ eventDate: '2026-06-14', eventEndDate: '2026-06-18' })
    expect(announcementPlacement(a, '2026-06-18')).toBe('on')
    expect(announcementPlacement(a, '2026-06-19')).toBe('past')
  })

  it('ignores dates that were cleared rather than never set', () => {
    const cleared = base({ eventDate: '2026-09-27', eventEndDate: '', showFrom: '', showUntil: '' })
    expect(announcementPlacement(cleared, '2026-09-27')).toBe('on')
    expect(announcementPlacement(cleared, '2026-10-04')).toBe('past')
  })

  it('keeps an announcement on indefinitely until it is taken off', () => {
    expect(announcementPlacement(base(), '2036-01-06')).toBe('on')
    const takenOff = base({ showUntil: '2026-12-26' })
    expect(announcementPlacement(takenOff, '2026-12-20')).toBe('on')
    expect(announcementPlacement(takenOff, '2026-12-27')).toBe('taken-off')
  })

  it('holds back both kinds until their first Sunday', () => {
    for (const a of [
      base({ showFrom: '2026-12-20' }),
      base({ showFrom: '2026-12-20', eventDate: '2027-01-24' }),
    ]) {
      expect(announcementPlacement(a, '2026-12-13')).toBe('later')
      expect(announcementPlacement(a, '2026-12-20')).toBe('on')
    }
  })

  it('lists an event taken off early only until its date passes', () => {
    const a = base({ eventDate: '2027-01-24', showUntil: '2027-01-02' })
    expect(announcementPlacement(a, '2027-01-03')).toBe('taken-off')
    expect(announcementPlacement(a, '2027-01-31')).toBe('past')
  })

  it('does not call something "later" when it was taken off before it ever showed', () => {
    const a = base({ showFrom: '2026-12-20', showUntil: '2026-12-19' })
    expect(announcementPlacement(a, '2026-12-13')).toBe('taken-off')
  })

  it('uses the date passed in, never wall-clock "today"', () => {
    const a = base({ eventDate: '2020-01-01' })
    expect(announcementPlacement(a, '2019-12-31')).toBe('on')
  })
})

describe('laterSundays', () => {
  it("lists the Sundays left before the event, including the event's own", () => {
    const a = base({ eventDate: '2027-01-17' })
    expect(laterSundays(a, '2027-01-03')).toEqual(['2027-01-10', '2027-01-17'])
    expect(laterSundays(a, '2027-01-17')).toEqual([])
  })

  it('runs to the last day of a range, and starts from the next Sunday after a weekday', () => {
    const a = base({ eventDate: '2027-01-07', eventEndDate: '2027-01-12' })
    expect(laterSundays(a, '2027-01-06')).toEqual(['2027-01-10'])
  })

  it('has none before a midweek event, or for an entry with no event date', () => {
    expect(laterSundays(base({ eventDate: '2027-01-06' }), '2027-01-03')).toEqual([])
    expect(laterSundays(base(), '2027-01-03')).toEqual([])
  })
})

describe('withoutBlankFields', () => {
  it('unsets cleared fields and keeps the rest', () => {
    const result = withoutBlankFields(
      base({
        topic: ' ',
        eventDate: '2026-09-27',
        eventEndDate: '',
        eventTime: null as unknown as string,
        showUntil: null as unknown as string,
        sortOrder: 3,
      }),
    )
    expect(result).toEqual(base({ eventDate: '2026-09-27', sortOrder: 3 }))
  })
})

describe('isEventDated', () => {
  it('is true only when eventDate is set', () => {
    expect(isEventDated(base({ eventDate: '2026-06-07' }))).toBe(true)
    expect(isEventDated(base())).toBe(false)
  })
})

describe('splitForBulletin', () => {
  it('puts dated entries under upcoming, soonest first, and the rest under general', () => {
    const { upcoming, general } = splitForBulletin(
      [
        base({ id: 'a', eventDate: '2026-06-14' }),
        base({ id: 'b' }),
        base({ id: 'c', eventDate: '2026-06-07' }),
      ],
      '2026-06-01',
    )
    expect(upcoming.map((a) => a.id)).toEqual(['c', 'a'])
    expect(general.map((a) => a.id)).toEqual(['b'])
  })

  it("prints general announcements in the church's own order, never-placed ones first", () => {
    const { general } = splitForBulletin(
      [base({ id: 'x', sortOrder: 2 }), base({ id: 'z' }), base({ id: 'y', sortOrder: 1 })],
      '2026-06-01',
    )
    expect(general.map((a) => a.id)).toEqual(['z', 'y', 'x'])
  })

  it('leaves out anything not on for that date', () => {
    const { upcoming, general } = splitForBulletin(
      [
        base({ id: 'past', eventDate: '2026-05-01' }),
        base({ id: 'later', showFrom: '2026-07-01' }),
        base({ id: 'off', showUntil: '2026-05-30' }),
        base({ id: 'on', eventDate: '2026-06-07' }),
      ],
      '2026-06-01',
    )
    expect(upcoming.map((a) => a.id)).toEqual(['on'])
    expect(general).toEqual([])
  })
})
