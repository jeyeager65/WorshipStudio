/**
 * A printed-bulletin announcement — deliberately separate from Slide Library announcement
 * slides (see library.ts's SlideLibraryItem): the two say different things by design (slides are
 * punchy/visual for on-screen display, print entries are more detailed and often forward-
 * looking), so this is its own list rather than reusing slide content.
 *
 * Which printed section an entry belongs to follows from what its line starts with:
 *   1. "Upcoming" starts with a date: `eventDate` is set — one specific day (or, with
 *      `eventEndDate`, a range). It drops off by itself once that date has passed.
 *   2. "Announcements" starts with a `topic`: no `eventDate`, even if the text mentions one. It
 *      stays on until someone takes it off.
 *
 * Everything is evaluated against a *service's own date*, never wall-clock "today" — see
 * announcementVisibility.ts.
 */
export interface Announcement {
  id: string
  /** The bold lead-in of an Announcements entry, e.g. "Women's Book Study". Absent on entries
   *  saved before topics existed, which simply print without one. */
  topic?: string
  /** Full body text, operator-typed — same "type the whole thing yourself" convention as
   *  ServiceItem.bulletinNote. */
  text: string
  eventDate?: string
  eventEndDate?: string
  /** Free-text time portion (e.g. "4:30pm", "1-6pm") — real bulletins format times too
   *  inconsistently to model structurally, so this is appended as typed. */
  eventTime?: string
  /** The first bulletin date this shows on. Unset means it shows straight away. */
  showFrom?: string
  /** The last date this shows on. Set by "Take off" (to the day before the bulletin it was taken
   *  off), so earlier bulletins still reprint as they were. */
  showUntil?: string
  /** Position within the Announcements section. Upcoming is always in date order instead. */
  sortOrder?: number
  updatedAt: string
  updatedByDevice: string
}
