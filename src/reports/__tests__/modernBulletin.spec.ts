import { describe, expect, it } from 'vitest'
import { lineGroups, renderModernBulletin } from '@/reports/modernBulletin'
import { iconBook, iconChalice, iconCross, iconMusic } from '@/reports/modernBulletinIcons'
import type { OrderOfWorshipDoc } from '@/utils/orderOfWorship'
import type { BulletinPage2Doc } from '@/utils/bulletinPage2'

const branding = {
  churchName: 'Grace Church',
  primaryColor: '#315EA8',
  secondaryColor: '#B08D3F',
}

const doc: OrderOfWorshipDoc = {
  title: 'Order of Worship',
  dateLine: 'Sunday, August 2, 2026 · Morning Worship',
  lines: [
    {
      role: 'Scriptural Call to Worship:',
      text: 'Psalm 100',
      kind: 'scripture',
      separatorBefore: false,
    },
    { text: 'Amazing Grace', kind: 'song', separatorBefore: true },
    { text: 'Doxology', kind: 'song', separatorBefore: false },
    {
      role: 'Prayer of Praise:',
      text: '',
      person: 'James',
      kind: 'bulletin-note',
      separatorBefore: true,
    },
    {
      role: 'Silent Reflection',
      text: '',
      note: '(a quiet moment)',
      kind: 'bulletin-note',
      separatorBefore: true,
    },
    {
      role: 'Worship Through the Word:',
      text: 'Matthew 5:1-5',
      person: 'Pastor Dan',
      kind: 'sermon',
      separatorBefore: true,
    },
    { role: 'Something Unmapped:', text: 'A line with no matching keyword', separatorBefore: true },
    { role: 'Offering Video:', text: '', kind: 'video', separatorBefore: true },
    {
      role: 'PowerPoint: Missions Update',
      text: '',
      kind: 'external-app',
      externalAppKind: 'presentation',
      separatorBefore: true,
    },
    {
      role: 'Video Hand-off',
      text: '',
      kind: 'external-app',
      externalAppKind: 'video',
      separatorBefore: true,
    },
    { role: 'Custom Hand-off', text: '', kind: 'external-app', separatorBefore: true },
  ],
  footer: { title: 'Heart Preparation', text: 'Be still and know.' },
}

const page2: BulletinPage2Doc = {
  title: 'Announcements',
  upcoming: [{ lead: 'Aug 9', text: 'Church picnic' }],
  general: [{ lead: 'Nursery', text: 'volunteers needed' }],
  servingSchedule: {
    headers: ['Role', 'This Week', 'Next Week'],
    rows: [
      { role: 'Nursery', thisWeek: ['Alex', 'Jamie'], nextWeek: ['TBD'] },
      { role: 'Greeters', thisWeek: ['TBD'], nextWeek: ['TBD'] },
    ],
  },
  footer: { title: 'Thought to Ponder', text: 'Grace upon grace.' },
}

describe('renderModernBulletin', () => {
  it('renders a genuine single-page PDF with no page2 or footer', async () => {
    const bytes = await renderModernBulletin(
      { title: doc.title, dateLine: doc.dateLine, lines: doc.lines },
      undefined,
      branding,
    )
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(bytes.length).toBeGreaterThan(1000)
  })

  it('renders every icon-matching branch (scripture, song grouping, sermon, unmapped) without throwing', async () => {
    const bytes = await renderModernBulletin(doc, undefined, branding)
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
  })

  it('renders a second page with announcements, serving schedule, and both footers', async () => {
    const bytes = await renderModernBulletin(doc, page2, branding)
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(bytes.length).toBeGreaterThan(1000)
  })
})

describe('lineGroups', () => {
  const rows = (lines: OrderOfWorshipDoc['lines']) =>
    lineGroups(lines).map((group) => [group.first, ...group.extraSongs].map((line) => line.text))

  it('folds a set of unlabelled songs into one row', () => {
    expect(
      rows([
        { text: 'Song One', kind: 'song', separatorBefore: false },
        { text: 'Song Two', kind: 'song', separatorBefore: false },
      ]),
    ).toEqual([['Song One', 'Song Two']])
  })

  it('gives a labelled song its own row, even straight after another song', () => {
    const lines: OrderOfWorshipDoc['lines'] = [
      { text: 'Response Song', kind: 'song', separatorBefore: true },
      {
        role: "The Lord's Supper",
        text: 'Communion Song',
        note: '(we will sing during the serving of the cup)',
        kind: 'song',
        separatorBefore: false,
      },
      { role: 'Closing Song', text: 'Last Song', kind: 'song', separatorBefore: false },
    ]
    expect(rows(lines)).toEqual([['Response Song'], ['Communion Song'], ['Last Song']])
    expect(lineGroups(lines)[1]!.first).toEqual(lines[1])
  })

  it("marks the Lord's Supper with a chalice, whatever kind of item it is", () => {
    const icon = (line: OrderOfWorshipDoc['lines'][number]) => lineGroups([line])[0]!.icon
    expect(icon({ role: "The Lord's Supper", text: 'A Song', kind: 'song' })).toBe(iconChalice)
    expect(icon({ role: 'The Lord’s Supper:', text: '', kind: 'bulletin-note' })).toBe(iconChalice)
    expect(icon({ role: 'Communion', text: '1 Cor. 11', kind: 'scripture' })).toBe(iconChalice)

    expect(icon({ role: 'Closing Song', text: 'A Song', kind: 'song' })).toBe(iconMusic)
    expect(icon({ text: 'A Song', kind: 'song' })).toBe(iconMusic)
    // Only the label counts, not a song that happens to have the word in its title.
    expect(icon({ text: 'Communion Hymn', kind: 'song' })).toBe(iconMusic)
    expect(icon({ role: 'Scripture Reading', text: 'John 1', kind: 'scripture' })).toBe(iconBook)
    expect(icon({ role: "The Lord's Supper", text: '', kind: 'sermon' })).toBe(iconCross)
  })

  it('keeps the note of a song folded into a set', () => {
    const [group] = lineGroups([
      { text: 'Song One', kind: 'song', separatorBefore: false },
      { text: 'Song Two', note: '(please be seated)', kind: 'song', separatorBefore: false },
    ])
    expect(group!.extraSongs[0]!.note).toBe('(please be seated)')
  })
})
