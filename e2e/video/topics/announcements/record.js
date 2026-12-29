import { recordTopic, humanClick, slowHumanClick, humanDrag, humanType, hover, fieldByLabel, inLatest } from '../../lib/recorder.js'
import { catchNextPdf, preparePdf } from '../../lib/pdfWindow.js'
import { seedSampleData } from '../../../helpers/seedSampleData.js'

// Looking after a bulletin's announcements: adding an event, holding one back, taking one off,
// reordering, looking ahead, then the Modern PDF. Narration in script.json.

// A Sunday three weeks after the next one, so it's a plausible date whenever this is recorded.
// In the order the date field takes its digits: month, day, year.
function eventDate() {
  const d = new Date()
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7) + 21)
  return `${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}${d.getFullYear()}`
}

async function entry(text, section) {
  const root = section ? `//*[@data-section="${section}"]` : ''
  const el = await $(`${root}//article[contains(@class,"entry")][contains(., "${text}")]`)
  await el.waitForExist({ timeout: 10000 })
  return el
}

async function scrollTo(el) {
  await browser.execute((node) => node.scrollIntoView({ behavior: 'smooth', block: 'start' }), el)
  await browser.pause(900)
}

recordTopic('Announcements', {
  setup: seedSampleData,

  async run({ say, sayDuring }) {
    await say('01-intro')

    await humanClick('a[href="#/announcements"]')
    const page = sayDuring('02-page')
    await browser.pause(3500)
    await hover('#on-bulletin-heading')
    await browser.pause(1500)
    await hover('#not-on-bulletin-heading')
    await page.waitFor()

    await hover('[data-section="upcoming"] h3')
    await say('03-upcoming')
    await hover('[data-section="announcements"] h3')
    await say('04-topics')

    const add = sayDuring('05-add')
    await slowHumanClick(await $('.toolbar-actions').$('button*=Add'))
    const dialog = await $('.v-dialog .v-card')
    await dialog.waitForDisplayed({ timeout: 10000 })
    await humanClick(await dialog.$('.section-option*=Upcoming'))
    await humanClick(await dialog.$('input[type="date"]'))
    // The click lands on whichever part of the date is under it; go back to the month first.
    for (let i = 0; i < 3; i++) await browser.keys('ArrowLeft')
    for (const digit of eventDate()) {
      await browser.keys(digit)
      await browser.pause(90)
    }
    await humanType(await fieldByLabel('Time (optional', dialog), '6:00pm')
    await add.waitFor()

    const text = sayDuring('06-text')
    await humanType(
      await dialog.$('textarea'),
      'Hymn sing and dessert in the fellowship hall. Everyone is welcome!',
      { charMs: 40 },
    )
    await text.waitFor()

    await hover(await dialog.$('.print-preview'))
    await say('07-preview')
    await slowHumanClick(await dialog.$('button*=Save'))
    await dialog.waitForExist({ timeout: 10000, reverse: true })
    await hover(await entry('Hymn sing', 'upcoming'))
    await say('08-added')

    const later = sayDuring('09-later')
    await browser.pause(1500)
    const vbs = await entry('Vacation Bible School', 'upcoming')
    await slowHumanClick(await vbs.$('button*=Take off'))
    await browser.pause(1200)
    // The first choice is the very next Sunday.
    await slowHumanClick(await inLatest('.v-overlay--active', '.v-list-item'))
    await hover(await entry('Vacation Bible School', 'later'))
    await later.waitFor()

    const takenOff = sayDuring('10-taken-off')
    const nursery = await entry('Nursery Volunteers', 'announcements')
    await slowHumanClick(await nursery.$('button*=Take off'))
    const off = await entry('Nursery Volunteers', 'taken-off')
    await hover(off)
    await browser.pause(2200)
    await slowHumanClick(await off.$('button*=Put back'))
    await takenOff.waitFor()

    const reorder = sayDuring('11-reorder')
    const reading = await entry('Reading the Bible Together', 'announcements')
    const above = await entry('Nursery Volunteers', 'announcements')
    await humanDrag(await reading.$('.entry-grip'), await above.$('.entry-grip'))
    await browser.pause(500)
    const first = await $('[data-section="announcements"]').$('.entry')
    if (!(await first.getText()).includes('Reading the Bible Together')) {
      throw new Error('The drag did not reorder the announcements')
    }
    await reorder.waitFor()

    const ahead = sayDuring('12-look-ahead')
    await slowHumanClick('button[aria-label="Next Sunday"]')
    await hover(await entry('Vacation Bible School', 'upcoming'))
    await ahead.waitFor()

    const bulletin = sayDuring('13-open-bulletin')
    await humanClick('button*=Go to next Sunday')
    await slowHumanClick('a*=Open Bulletin')
    await browser.waitUntil(async () => (await $$('.bulletin-content-card').length) === 2, {
      timeout: 10000,
      timeoutMsg: 'The bulletin did not show both pages',
    })
    await browser.pause(2500)
    await scrollTo(await $('.bulletin-content-card:last-of-type'))
    await bulletin.waitFor()

    await scrollTo(await $('.bulletin-hero'))
    const pdf = sayDuring('14-open-pdf')
    await hover('.style-picker')
    await browser.pause(1000)
    const caught = await catchNextPdf()
    await slowHumanClick('button*=Open PDF')
    const file = await caught()
    const sheet = preparePdf(file, 'Sunday Bulletin', 'zoom=125')
    const closeUp = preparePdf(file, 'Sunday Bulletin close up', 'zoom=250,396,20')
    try {
      await browser.pause(6000)
      await pdf.waitFor()
      sheet.show()
      await say('15-pdf')
      closeUp.show()
      await say('16-pdf-close')
    } finally {
      closeUp.close()
      sheet.close()
    }
    await browser.pause(600)

    const edit = sayDuring('17-edit')
    await scrollTo(await $('.bulletin-content-card:last-of-type'))
    await slowHumanClick('a*=Edit Announcements')
    await edit.waitFor()

    await say('18-outro')
  },
})
