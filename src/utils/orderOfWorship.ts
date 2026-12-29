import type { Service, ServiceItem, RoleAssignment, SermonPassage } from '@/models/service'
import type { Song } from '@/models/song'
import type { SlideLibraryItem } from '@/models/library'
import type { BulletinSettings, SongCollectionDefinition } from '@/models/settings'
import type { ExternalAppProfile } from '@/adapters/types'
import { buildBulletinDocument } from '@/reports/builders/bulletin'
import { formatServiceTime } from '@/utils/serviceTime'
import { referenceWithPage } from '@/utils/pageNumber'

export interface OrderOfWorshipLine {
  /** Bold label, e.g. "Scripture Reading:" — absent for a plain song line. */
  role?: string
  text: string
  person?: string
  /** An optional second line under this entry, e.g. "(after this song children up to grade 4
   *  can be dismissed to a children's lesson)" or a sermon's main passage reference. */
  note?: string
  /** The originating item's type — only used to decide spacing/separators (see
   *  `separatorBefore` below), so hand-built lines in tests are free to omit it. */
  kind?: ServiceItem['type']
  /** External App Hand-off items only — the resolved profile's own kind (e.g. "presentation"),
   *  used to pick a more specific icon than the generic fallback (see modernBulletin.ts's
   *  iconForLine). Undefined when the profile no longer exists. */
  externalAppKind?: ExternalAppProfile['kind']
  /** Whether a visual separator (and normal spacing) should precede this line when rendered.
   *  False only when this and the previous line are both songs, so a multi-song worship set
   *  reads as one flowing block instead of being chopped up by a divider/blank line between
   *  every single song — every other item boundary gets one. Always false for the first line. */
  separatorBefore?: boolean
}

export interface OrderOfWorshipDoc {
  title: string
  dateLine: string
  lines: OrderOfWorshipLine[]
  /** This week's front-page footer quote (Service.bulletinPage1Footer), with its
   *  church-configured title — absent when the footer is disabled in Settings or nothing was
   *  typed for this service. */
  footer?: { title: string; text: string }
}

// An item's "who's doing this" is a role name, not a Person id directly — the actual person is
// whoever that service's Assignments has for this role (RoleAssignment.personId), so assigning
// it there is what fills this in. Absent role (or no matching/unassigned RoleAssignment) means
// no one shows, same as before — e.g. a "Silent Preparation" bulletin note needs no one at all.
function resolveRolePerson(
  roleId: string | undefined,
  assignments: RoleAssignment[] | undefined,
  personNames: Map<string, string>,
): string | undefined {
  if (!roleId) return undefined
  const assignment = assignments?.find((a) => a.roleId === roleId)
  return assignment?.personId ? personNames.get(assignment.personId) : undefined
}

/** `bulletinLabel` always wins over a type's own default heading — this is what lets, e.g., a
 *  scripture item read "Scriptural Call to Worship:" instead of the hardcoded default, or a
 *  song (which has no default at all) get one like "Tithes and Offerings:". */
function roleFor(item: ServiceItem, defaultRole: string | undefined): string | undefined {
  return item.bulletinLabel ?? defaultRole
}

function songLine(
  item: Extract<ServiceItem, { type: 'song' }>,
  songs: Map<string, Song>,
  assignments: RoleAssignment[] | undefined,
  personNames: Map<string, string>,
  collectionDefinitions: SongCollectionDefinition[],
): OrderOfWorshipLine {
  const song = songs.get(item.songId)
  const collection = song?.collections[0]
  const number = collection?.number?.trim()
  const abbreviation = collectionDefinitions
    .find((definition) => definition.id === collection?.collectionId)
    ?.abbreviation?.trim()
  const citation = number ? [abbreviation, number].filter(Boolean).join(' ') : ''
  return {
    role: roleFor(item, undefined),
    text: `${song?.title ?? 'Unknown song'}${citation ? ` ${citation}` : ''}`,
    person: resolveRolePerson(item.roleId, assignments, personNames),
    note: item.bulletinNote,
  }
}

function slideRefLine(
  item: Extract<ServiceItem, { type: 'slide-ref' }>,
  assignments: RoleAssignment[] | undefined,
  personNames: Map<string, string>,
): OrderOfWorshipLine {
  // buildLines already filters out a slide item with no bulletinLabel, so roleFor always
  // resolves to that label here — same "the label is the whole line" shape as media/video. The
  // slide's own on-screen label/text isn't reproduced (a "Service Starting Soon" countdown or a
  // QR slide isn't what a real printed bulletin shows), only what the operator explicitly typed.
  return {
    role: roleFor(item, undefined),
    text: '',
    person: resolveRolePerson(item.roleId, assignments, personNames),
    note: item.bulletinNote,
  }
}

/**
 * One line per service item, in the order they already appear — "eliminates re-typing the
 * weekly bulletin from scratch" (feature-spec.md's Order of Worship section) since almost
 * everything needed is already in the service data.
 */
function buildLines(
  service: Service,
  songs: Map<string, Song>,
  slides: Map<string, SlideLibraryItem>,
  bulletinPersonNames: Map<string, string>,
  collectionDefinitions: SongCollectionDefinition[],
  externalAppProfiles: Map<string, ExternalAppProfile>,
): OrderOfWorshipLine[] {
  const assignments = service.assignments
  // A media/video/slide/external-app item has nothing printable of its own (unlike a song or
  // scripture reference) — it only belongs in the bulletin when the operator has explicitly
  // given it a bulletinLabel to print (e.g. "Offering Video", a custom slide used as a spoken/
  // led moment like "Silent Preparation", or "PowerPoint: Missions Update" for a hand-off item);
  // with none set, it's left out rather than printed under whatever label it happens to carry
  // on-screen (a "Service Starting Soon" countdown or a "Visit Our Website" QR slide isn't a
  // bulletin line by default, and neither is an unlabeled External App Hand-off).
  const printableItems = service.items.filter((item) => {
    if (
      (item.type === 'media' ||
        item.type === 'video' ||
        item.type === 'slide-ref' ||
        item.type === 'text-slide' ||
        item.type === 'external-app') &&
      !item.bulletinLabel
    )
      return false
    return true
  })
  const lines = printableItems.map((item): OrderOfWorshipLine => {
    const line = lineFor(
      item,
      songs,
      slides,
      assignments,
      bulletinPersonNames,
      collectionDefinitions,
      externalAppProfiles,
    )
    return { ...line, kind: item.type }
  })
  // A pure post-pass (rather than computed inline above) since it needs to look at the
  // *previous* item's kind, which isn't available yet while still building the current line.
  return lines.map((line, index) => ({
    ...line,
    separatorBefore: index > 0 && !(line.kind === 'song' && lines[index - 1].kind === 'song'),
  }))
}

/** A sermon's second line: its title (when a bulletinLabel took the heading), its main passage,
 *  then the operator's own note. A note that already spells out the title or passage — the only way
 *  to print a page number before passages had one of their own — isn't made to repeat it. */
function sermonNote(
  title: string | undefined,
  passage: SermonPassage | undefined,
  note: string | undefined,
): string | undefined {
  const comparable = (text: string) => text.toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ')
  const noteText = comparable(note ?? '')
  const noteHas = (text: string) => noteText.includes(comparable(text))
  // Looked for outside the reference, whose own chapter and verses could be the same number.
  const pageInNote = (reference: string, pageNumber: string) =>
    noteText
      .replace(comparable(reference), '')
      .split(/[^\d-]+/)
      .includes(comparable(pageNumber))
  const missingPage =
    passage?.pageNumber && !pageInNote(passage.reference, passage.pageNumber)
      ? passage.pageNumber
      : undefined
  const passageInNote = !!passage && noteHas(passage.reference) && !missingPage
  const lead = [
    title && !noteHas(title) ? title : undefined,
    passage?.reference && !passageInNote
      ? referenceWithPage(passage.reference, missingPage)
      : undefined,
  ]
    .filter(Boolean)
    .join(' · ')
  if (!note) return lead || undefined
  if (!lead) return note
  // "Isaiah 50:4-11 (p. 611)" reads as one phrase; anything else is set apart.
  return `${lead}${note.startsWith('(') ? ' ' : ' · '}${note}`
}

function lineFor(
  item: ServiceItem,
  songs: Map<string, Song>,
  slides: Map<string, SlideLibraryItem>,
  assignments: RoleAssignment[] | undefined,
  personNames: Map<string, string>,
  collectionDefinitions: SongCollectionDefinition[],
  externalAppProfiles: Map<string, ExternalAppProfile>,
): OrderOfWorshipLine {
  switch (item.type) {
    case 'song':
      return songLine(item, songs, assignments, personNames, collectionDefinitions)
    case 'scripture':
      return {
        role: roleFor(item, 'Scripture Reading:'),
        text: referenceWithPage(item.reference, item.pageNumber),
        person: resolveRolePerson(item.roleId, assignments, personNames),
        note: item.bulletinNote,
      }
    case 'slide-ref':
      return slideRefLine(item, assignments, personNames)
    case 'text-slide':
      // buildLines already filters out a slide item with no bulletinLabel — see slideRefLine's
      // own comment for why the slide's own on-screen content isn't reproduced here either.
      return {
        role: roleFor(item, undefined),
        text: '',
        person: resolveRolePerson(item.roleId, assignments, personNames),
        note: item.bulletinNote,
      }
    case 'media':
      // buildLines already filters out a media item with no bulletinLabel, so roleFor always
      // resolves to that label here — same "the label is the whole line" shape as slide-ref.
      return {
        role: roleFor(item, undefined),
        text: '',
        person: resolveRolePerson(item.roleId, assignments, personNames),
        note: item.bulletinNote,
      }
    case 'video':
      return {
        role: roleFor(item, undefined),
        text: '',
        person: resolveRolePerson(item.roleId, assignments, personNames),
        note: item.bulletinNote,
      }
    case 'audio':
      return {
        role: roleFor(item, undefined),
        text: '[Audio]',
        person: resolveRolePerson(item.roleId, assignments, personNames),
        note: item.bulletinNote,
      }
    case 'external-app':
      // buildLines already filters out an external-app item with no bulletinLabel, so roleFor
      // always resolves to that label here — same "the label is the whole line" shape as media/
      // video/slide-ref (a hand-off to another program has nothing else printable of its own).
      return {
        role: roleFor(item, undefined),
        text: '',
        person: resolveRolePerson(item.roleId, assignments, personNames),
        note: item.bulletinNote,
        externalAppKind: externalAppProfiles.get(item.profileId)?.kind,
      }
    case 'sermon': {
      // The sermon's own title (when set) is normally the heading — a real bulletin names the
      // sermon, not a generic "Worship Through the Word" label. But a church can also set a
      // bulletinLabel of its own (e.g. to keep a fixed "Worship Through the Word" heading every
      // week); when both exist, the label wins the heading slot, so the title would otherwise
      // just vanish — instead it moves down to the second line, alongside the main passage
      // reference. An explicit bulletinNote follows them.
      const mainPassage = item.passages.find((p) => p.id === item.mainPassageId)
      return {
        role: roleFor(item, item.title ?? 'Worship Through the Word'),
        text: '',
        person: resolveRolePerson(item.roleId, assignments, personNames),
        note: sermonNote(
          item.bulletinLabel ? item.title : undefined,
          mainPassage,
          item.bulletinNote,
        ),
      }
    }
    case 'bulletin-note':
      return {
        role: roleFor(item, 'Note'),
        text: '',
        person: resolveRolePerson(item.roleId, assignments, personNames),
        note: item.bulletinNote,
      }
    case 'placeholder':
      return {
        role: roleFor(item, item.label),
        text: '(to be filled in)',
        person: resolveRolePerson(item.roleId, assignments, personNames),
        note: item.bulletinNote,
      }
  }
}

export function buildOrderOfWorship(
  service: Service,
  songList: Song[],
  slideList: SlideLibraryItem[],
  personNames: Map<string, string>,
  formalPersonNames: Map<string, string> = personNames,
  // Optional (defaults to the same church-chosen defaults Settings itself starts with) so every
  // existing caller/test that predates Settings → Bulletin keeps working unchanged.
  bulletin?: BulletinSettings['page1'],
  collectionDefinitions: SongCollectionDefinition[] = [],
  externalAppProfiles: Map<string, ExternalAppProfile> = new Map(),
): OrderOfWorshipDoc {
  const songs = new Map(songList.map((s) => [s.id, s]))
  const slides = new Map(slideList.map((s) => [s.id, s]))
  const dateLabel = new Date(`${service.date}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
  const timeLabel = formatServiceTime(service.time)
  const dateLine = `${dateLabel}${timeLabel ? ` · ${timeLabel}` : ''}`
  const footerEnabled = bulletin?.footer.enabled ?? true

  return {
    title: bulletin?.title ?? 'Order of Worship',
    dateLine,
    // A bulletin is a formal document, so titles apply to every participant—not only the
    // preacher. The ordinary-name map remains the fallback for older callers that do not yet
    // provide a distinct formal-name map.
    lines: buildLines(
      service,
      songs,
      slides,
      formalPersonNames,
      collectionDefinitions,
      externalAppProfiles,
    ),
    footer:
      footerEnabled && service.bulletinPage1Footer
        ? {
            title: bulletin?.footer.title ?? 'Heart Preparation',
            text: service.bulletinPage1Footer,
          }
        : undefined,
  }
}

export function toPlainText(doc: OrderOfWorshipDoc): string {
  const parts = [doc.title, doc.dateLine, '']
  for (const line of doc.lines) {
    // A blank line marks a real separator between items — skipped between consecutive songs
    // (see `separatorBefore`'s doc comment) so a multi-song worship set isn't broken up by gaps.
    if (line.separatorBefore) parts.push('')
    const label = line.role ? `${line.role} ` : ''
    const person = line.person ? ` — ${line.person}` : ''
    parts.push(`${label}${line.text}${person}`.trim())
    if (line.note) parts.push(line.note)
  }
  if (doc.footer) {
    parts.push('', doc.footer.title, doc.footer.text)
  }
  return parts.join('\n')
}

export function toHtml(doc: OrderOfWorshipDoc): string {
  const lineHtml = doc.lines
    .map((line) => {
      const label = line.role ? `<strong>${escapeHtml(line.role)}</strong> ` : ''
      const note = line.note
        ? `<p style="margin:0 0 6px 0;color:#555;">${escapeHtml(line.note)}</p>`
        : ''
      // Extra space between items (skipped between consecutive songs so a multi-song worship
      // set reads as one flowing block) — no visible rule/line, just spacing.
      const margin = line.separatorBefore ? '8px 0 2px 0' : '2px 0'
      // A table row (rather than float/flex) keeps the person's name reliably right-aligned
      // when this markup is pasted into email clients or opened in Word, both of which have
      // spotty CSS support.
      if (line.person) {
        return (
          `<table style="width:100%;border-collapse:collapse;margin:${margin};"><tr>` +
          `<td style="text-align:left;padding:0;">${label}${escapeHtml(line.text)}</td>` +
          `<td style="text-align:right;padding:0;white-space:nowrap;"><em>${escapeHtml(line.person)}</em></td>` +
          `</tr></table>${note}`
        )
      }
      return `<p style="margin:${margin};">${label}${escapeHtml(line.text)}</p>${note}`
    })
    .join('\n')
  const footerHtml = doc.footer
    ? `<div style="margin-top:16px;padding-top:8px;border-top:1px solid #ddd;">` +
      `<strong>${escapeHtml(doc.footer.title)}</strong>` +
      `<p style="margin:2px 0 0;color:#555;">${escapeHtml(doc.footer.text)}</p>` +
      `</div>`
    : ''
  // No font-family anywhere: this is what the Copy button pastes into an email, a newsletter or
  // the church's own document, and it should take on that app's font rather than force one. The
  // Word/PDF exports are standalone documents and set their own.
  return (
    `<div>` +
    `<h2 style="text-align:center;margin-bottom:0;">${escapeHtml(doc.title)}</h2>` +
    `<p style="text-align:center;color:#555;margin-top:4px;">${escapeHtml(doc.dateLine)}</p>` +
    lineHtml +
    footerHtml +
    `</div>`
  )
}

/**
 * A real .docx (OOXML) file — genuinely opens in Word, Google Docs, mobile Office apps, and
 * anything else that checks actual file contents, unlike the older "HTML saved with a .doc
 * extension" trick this used before. Built directly from the same OrderOfWorshipDoc/Line
 * structure toHtml/toPlainText use (including separatorBefore), rather than converting the HTML
 * output, so all three renderers stay in sync from one source of truth.
 */
export async function toDocxBlob(doc: OrderOfWorshipDoc): Promise<Blob> {
  // Compatibility wrapper retained for callers/tests while actual Word generation now lives
  // in the shared report subsystem. The comparatively large renderer remains lazy-loaded.
  const { renderDocx } = await import('@/reports/renderers/docx')
  const bytes = await renderDocx(
    buildBulletinDocument(doc, {
      churchName: 'Worship Studio',
      primaryColor: '#4C7FE8',
      secondaryColor: '#B08D3F',
    }),
  )
  return new Blob([bytes.slice().buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  })
}

function escapeHtml(value: string): string {
  const div = document.createElement('div')
  div.textContent = value
  return div.innerHTML
}
