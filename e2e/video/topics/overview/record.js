import { recordTopic, humanClick, slowHumanClick } from '../../lib/recorder.js'
import { seedSampleData } from '../../../helpers/seedSampleData.js'

// A quick tour of every area of the app, for someone who's never seen it. Narration in
// script.json; each say() holds for its line. Formerly video/overview.record.js, the pipeline's
// proof of concept.

recordTopic('Overview', {
  setup: seedSampleData,

  async run({ say, sayDuring }, { servicesNav }) {
    await say('01-intro')
    await say('02-intro2')

    await humanClick('.v-tab*=Plan')
    await say('03-plan-ahead')

    await humanClick('.v-tab*=Schedule')
    await say('04-schedule')

    const tour = [
      ['a[href="#/library/songs"]', '05-songs'],
      ['a[href="#/library/slides"]', '06-slides'],
      ['a[href="#/library/media"]', '07-media'],
      ['a[href="#/library/themes"]', '08-themes'],
      ['a[href="#/people"]', '09-people'],
      ['a[href="#/roles"]', '10-roles'],
      ['a[href="#/announcements"]', '11-announcements'],
      ['a[href="#/library/service-templates"]', '12-templates'],
      ['a[href="#/reports"]', '13-reports'],
      ['a[href="#/settings"]', '14-settings'],
    ]
    for (const [link, line] of tour) {
      await humanClick(link)
      await say(line)
    }

    await humanClick(servicesNav)
    // The first card can be a midweek service with nothing in it, so pick the coming Sunday by its
    // sermon. Not by service type: on the first Sunday of a month it's a Sunday Communion.
    await slowHumanClick(await $('.service-card*=The Good Shepherd'))
    await say('15-open-service')

    // Selecting an item only lists its slides; the preview fills in once a slide is clicked. A
    // song shows it best — two verses, so the preview visibly changes. No audience display
    // needed: while not presenting, this only moves the preview.
    const preview = sayDuring('16-live-preview')
    await humanClick(await $('.service-item*=Come Thou Fount'))
    const slides = await $$('.slide-row')
    await slowHumanClick(slides[0])
    await browser.pause(2000)
    if (slides.length > 1) await slowHumanClick(slides[1])
    await preview.waitFor()

    await humanClick('a*=Assignments')
    await say('17-assignments')

    await humanClick(servicesNav)
    await say('18-outro')
  },
})
