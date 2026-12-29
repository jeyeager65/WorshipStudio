/**
 * Formats a Date as a local YYYY-MM-DD calendar date.
 *
 * Service dates have no timezone semantics. Using `toISOString()` here would first convert the
 * instant to UTC and can therefore return tomorrow or yesterday near local midnight.
 */
export function localCalendarDate(date: Date = new Date()): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

/** `date` (YYYY-MM-DD) moved by whole calendar days, staying in local time throughout. */
export function addCalendarDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00`)
  d.setDate(d.getDate() + days)
  return localCalendarDate(d)
}

/** The Sunday on or after `date`. */
export function sundayOnOrAfter(date: string): string {
  return addCalendarDays(date, (7 - new Date(`${date}T00:00:00`).getDay()) % 7)
}
