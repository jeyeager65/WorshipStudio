import { recordTopic, humanClick, slowHumanClick, humanType, hover, fieldByLabel, inLatest } from '../../lib/recorder.js'
import { seedSampleData } from '../../../helpers/seedSampleData.js'

// Creating a service from the sample "Sunday Worship" template, filling a scripture slot and two
// song slots, saving, then a glance at Assignments and Bulletin. Narration in script.json.

// Vuetify renders a select's options in an overlay outside the field, so scope option lookups
// to the open menu rather than the whole page (a service type and a template share a name).
async function chooseFromSelect(fieldSelector, optionText) {
  await humanClick(fieldSelector)
  const option = await inLatest('.v-overlay--active', `.v-list-item*=${optionText}`)
  await humanClick(option)
}

async function fillSlot(slotText) {
  await slowHumanClick(await $(`.service-item*=${slotText}`))
  await humanClick('button*=Fill In This Slot')
}

recordTopic('Building a service', {
  setup: seedSampleData,

  async run({ say, sayDuring }) {
    await say('01-intro')

    await humanClick('a*=Create Service')
    await say('02-create')

    await hover('.details-grid')
    const details = sayDuring('03-details')
    await chooseFromSelect('.service-type-field', 'Sunday Worship')
    await chooseFromSelect('.template-field', 'Sunday Worship')
    await details.waitFor()

    const sermon = sayDuring('04-sermon')
    await humanType(await fieldByLabel('Sermon Title'), 'Our Shepherd King')
    await sermon.waitFor()

    await slowHumanClick('button*=Create & Open Service')
    await $('.service-item').waitForExist({ timeout: 15000 })
    await say('05-open')

    await hover(await $('.service-item*=Placeholder'))
    await say('06-order')

    const scripture = sayDuring('07-fill-scripture')
    await fillSlot('Scriptural Call to Worship')
    await humanType(await fieldByLabel('Reference'), 'Psalm 23')
    await scripture.waitFor()
    await slowHumanClick('button*=Add Scripture')
    await say('08-scripture-added')

    const song = sayDuring('09-fill-song')
    await fillSlot('Song Placeholder')
    await humanType(await fieldByLabel('Search songs'), 'Holy')
    await song.waitFor()
    await slowHumanClick(await inLatest('.v-dialog', '.v-list-item*=Holy, Holy, Holy'))
    // The new song is selected, but the preview only fills in once one of its slides is clicked.
    const added = sayDuring('10-song-added')
    await $('.slide-row').waitForExist({ timeout: 10000 })
    await browser.pause(1500)
    await slowHumanClick(await $('.slide-row'))
    await added.waitFor()

    const second = sayDuring('11-second-song')
    await fillSlot('Song Placeholder')
    await humanType(await fieldByLabel('Search songs'), 'Be Thou')
    await humanClick(await inLatest('.v-dialog', '.v-list-item*=Be Thou My Vision'))
    await second.waitFor()

    // The app bar's Save; a freshly created service is unsaved until it's pressed.
    await slowHumanClick('button*=Save')
    await say('12-save')

    await humanClick('a*=Assignments')
    await say('13-assignments')

    await humanClick('a*=Back to Service')
    await humanClick('a*=Bulletin')
    await say('14-bulletin')

    await humanClick('a[href="#/"]')
    await say('15-outro')
  },
})
