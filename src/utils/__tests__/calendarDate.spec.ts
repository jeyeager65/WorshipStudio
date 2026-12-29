import { describe, expect, it } from 'vitest'
import { addCalendarDays, localCalendarDate, sundayOnOrAfter } from '@/utils/calendarDate'

describe('localCalendarDate', () => {
  it('preserves the local calendar day late at night', () => {
    const lateLocalDate = {
      getFullYear: () => 2026,
      getMonth: () => 7,
      getDate: () => 1,
      // This is the value the old implementation incorrectly reduced to 2026-08-02.
      toISOString: () => '2026-08-02T03:30:00.000Z',
    } as Date

    expect(localCalendarDate(lateLocalDate)).toBe('2026-08-01')
  })

  it('pads single-digit months and days', () => {
    expect(localCalendarDate(new Date(2026, 0, 2, 12))).toBe('2026-01-02')
  })
})

describe('addCalendarDays', () => {
  it('crosses month, year and daylight-saving boundaries by calendar day', () => {
    expect(addCalendarDays('2026-12-28', 7)).toBe('2027-01-04')
    expect(addCalendarDays('2027-01-03', -1)).toBe('2027-01-02')
    expect(addCalendarDays('2026-10-31', 2)).toBe('2026-11-02')
  })
})

describe('sundayOnOrAfter', () => {
  it('is the date itself on a Sunday, otherwise the next one', () => {
    expect(sundayOnOrAfter('2027-01-03')).toBe('2027-01-03')
    expect(sundayOnOrAfter('2027-01-04')).toBe('2027-01-10')
    expect(sundayOnOrAfter('2027-01-02')).toBe('2027-01-03')
  })
})
