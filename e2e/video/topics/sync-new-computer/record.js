import { recordTopic, humanClick, slowHumanClick, humanType, hover, fieldByLabel } from '../../lib/recorder.js'
import { seedSampleData } from '../../../helpers/seedSampleData.js'

// Join only treats the configured folder as a real library once it knows its church's name, and
// the sample data leaves that blank — so name the church before recording, the way the first
// computer's setup would have.
async function nameTheChurch() {
  await $('a[href="#/settings"]').click()
  const branding = await $('.v-list-item*=Branding')
  await branding.waitForClickable({ timeout: 10000 })
  await branding.click()
  const label = await $('label*=Church or ministry name')
  await label.waitForExist({ timeout: 10000 })
  const field = await $(`input[aria-labelledby="${await label.getAttribute('id')}"]`)
  await field.click()
  await browser.keys(['Control', 'a', 'Control'])
  await browser.keys('Backspace')
  await field.addValue('Grace Community Church')
  const save = await $('button*=Save')
  await save.waitForClickable({ timeout: 10000 })
  await save.click()
  const servicesNav = await $('a[href="#/"]')
  await servicesNav.waitForClickable({ timeout: 10000 })
  await servicesNav.click()
  await $('.service-card').waitForExist({ timeout: 10000 })
}

// Setting up a second desktop against an existing synced library: the setup wizard's "Join an
// existing library" path, then where the folder lives in Settings.
//
// The sandbox's library folder is already set (resetAppDataDir), and seeding fills it, so the
// wizard finds a real library there. Change Folder itself is only pointed at, never pressed: it
// opens a native OS dialog WebDriver can't drive (see setup-wizard.spec.js). Which steps the
// join path shows after the library step can change, so each is narrated only if it appears.

async function continueWizard() {
  await humanClick('button*=Continue')
}

async function stepShowing(heading) {
  return $(`h1*=${heading}`)
    .waitForExist({ timeout: 4000 })
    .then(() => true)
    .catch(() => false)
}

recordTopic('Setting up another computer', {
  async setup() {
    await seedSampleData()
    await nameTheChurch()
  },

  async run({ say, sayDuring }) {
    await say('01-intro')
    await say('02-sync-first')

    await humanClick('a[href="#/settings"]')
    await slowHumanClick('button*=Run Setup Wizard')
    await $('h1*=Set up Worship Studio').waitForExist({ timeout: 10000 })
    await say('03-wizard')

    await slowHumanClick(await $('.mode-card*=Join an existing library'))
    await say('04-join')

    await continueWizard()
    await $('h1*=Point at your church').waitForExist({ timeout: 10000 })
    const chooseFolder = await $('.import-card*=Shared library folder').then((card) => card.$('button'))
    await hover(chooseFolder)
    await say('05-folder')

    // Walk the remaining steps until the finish page, narrating the ones the video covers.
    for (let step = 0; step < 6; step++) {
      await continueWizard()
      if (await stepShowing('is ready')) break
      if (await stepShowing('Name this device')) {
        const device = sayDuring('06-device')
        await humanType(await fieldByLabel('Device name'), 'Sanctuary Booth', { replace: true })
        await device.waitFor()
      } else if (await stepShowing('Choose what each screen shows')) {
        await hover('h1*=Choose what each screen shows')
        await say('07-displays')
      }
    }

    await $('h1*=is ready').waitForExist({ timeout: 10000 })
    await say('08-finish')

    await slowHumanClick('button*=Open Services')
    await humanClick('a[href="#/settings"]')
    await humanClick('.v-list-item*=Library & Sync')
    await say('09-settings')

    await say('10-outro')
  },
})
