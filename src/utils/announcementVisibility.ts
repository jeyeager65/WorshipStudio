import type { Announcement } from '@/models/announcement'
import { addCalendarDays, sundayOnOrAfter } from '@/utils/calendarDate'

/** Where an entry stands for one particular bulletin:
 *   - `on`: it prints.
 *   - `later`: its first Sunday hasn't come yet.
 *   - `taken-off`: someone took it off, and it can be put back.
 *   - `past`: its event is over, so nobody needs to see it any more. */
export type AnnouncementPlacement = 'on' | 'later' | 'taken-off' | 'past'

/** Compared against the bulletin's own date, never wall-clock "today", since a bulletin can
 *  reasonably be generated ahead of or after the fact. Dates are tested for truthiness rather than
 *  `undefined`: a date field that was cleared is saved as '' in older entries. */
export function announcementPlacement(
  announcement: Announcement,
  serviceDate: string,
): AnnouncementPlacement {
  const { eventDate, eventEndDate, showFrom, showUntil } = announcement
  if (eventDate && (eventEndDate || eventDate) < serviceDate) return 'past'
  // Taken off on the very first Sunday it would have shown leaves showUntil before showFrom: it
  // never shows at all, so it's "taken off" on earlier bulletins too rather than "later".
  if (showUntil && (showUntil < serviceDate || (showFrom && showUntil < showFrom))) {
    return 'taken-off'
  }
  if (showFrom && serviceDate < showFrom) return 'later'
  return 'on'
}

/** The Sundays after `serviceDate` on which an event could still be announced, soonest first —
 *  what it can be held back until. Empty for an entry with no event date, and for an event over
 *  before the next Sunday. */
export function laterSundays(announcement: Announcement, serviceDate: string): string[] {
  const lastDay = announcement.eventEndDate || announcement.eventDate
  const sundays: string[] = []
  if (!lastDay) return sundays
  let sunday = sundayOnOrAfter(addCalendarDays(serviceDate, 1))
  while (sunday <= lastDay) {
    sundays.push(sunday)
    sunday = addCalendarDays(sunday, 7)
  }
  return sundays
}

/** Drops optional fields that were cleared in the form — a cleared date input leaves '' (or null,
 *  from Vuetify's clear button) behind, where the model means "not set". */
export function withoutBlankFields(announcement: Announcement): Announcement {
  return {
    ...announcement,
    topic: announcement.topic?.trim() || undefined,
    eventDate: announcement.eventDate || undefined,
    eventEndDate: announcement.eventEndDate || undefined,
    eventTime: announcement.eventTime?.trim() || undefined,
    showFrom: announcement.showFrom || undefined,
    showUntil: announcement.showUntil || undefined,
  }
}

/** "Upcoming" (starts with a date) vs "Announcements" (starts with a topic) — see Announcement's
 *  own doc comment. */
export function isEventDated(announcement: Announcement): boolean {
  return !!announcement.eventDate
}

/** The church's own order. Entries never placed by hand come first, so a newly added one (which
 *  is given the next number) lands at the end; the id breaks ties because files are otherwise
 *  listed in no meaningful order. */
export function compareSortOrder(a: Announcement, b: Announcement): number {
  return (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id.localeCompare(b.id)
}

/** Announcements printing on `serviceDate`, split into the two bulletin sections — Upcoming
 *  soonest-first, Announcements in the church's own order. */
export function splitForBulletin(
  announcements: Announcement[],
  serviceDate: string,
): { upcoming: Announcement[]; general: Announcement[] } {
  const visible = announcements.filter((a) => announcementPlacement(a, serviceDate) === 'on')
  const upcoming = visible
    .filter(isEventDated)
    .sort(
      (a, b) => (a.eventDate ?? '').localeCompare(b.eventDate ?? '') || a.id.localeCompare(b.id),
    )
  const general = visible.filter((a) => !isEventDated(a)).sort(compareSortOrder)
  return { upcoming, general }
}
