import { execFileSync } from 'node:child_process'
import {
  recordTopic,
  humanClick,
  slowHumanClick,
  humanType,
  hover,
  fieldByLabel,
  parkPresentationWindow,
} from '../../lib/recorder.js'
import { seedSampleData } from '../../../helpers/seedSampleData.js'

// Running a sample service live: readiness check, choosing the audience display, the transport
// bar, Blank Screen / Background Only, looking ahead while live, then pairing a phone remote.
//
// On a machine with a second monitor the presentation goes there, as it would at church. With
// only one, Start Presenting would cover the recorded region, so the audience window is moved
// to the right of it (parkPresentationWindow) — the video then shows the operator's view, with
// the audience output visible in the Current preview.

function screenCount() {
  const output = execFileSync('powershell', [
    '-NoProfile',
    '-Command',
    'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Screen]::AllScreens.Count',
  ]).toString('utf-8')
  return Number.parseInt(output.trim(), 10) || 1
}

async function pressKey(key) {
  await browser.keys(key)
  await browser.pause(400)
}

recordTopic('Presenting live', {
  setup: seedSampleData,

  async run({ say, sayDuring }, { serviceCard }) {
    await say('01-intro')

    await slowHumanClick(serviceCard)
    await $('.service-item').waitForExist({ timeout: 15000 })
    await say('02-open')

    await slowHumanClick('button*=Start Presenting')
    await say('03-start')

    // A fresh sandbox has no audience display chosen, so the readiness check always shows,
    // with that as its blocker; walked through the same way remote-select-service.spec.js does.
    const readiness = await $('.readiness-dialog-title')
    if (await readiness.waitForExist({ timeout: 8000 }).catch(() => false)) {
      await hover(readiness)
      await say('04-readiness')
      await slowHumanClick(await $('.readiness-issue-row.is-blocker'))
    }

    const displayDialog = await $('.presentation-display-dialog')
    if (await displayDialog.waitForExist({ timeout: 8000 }).catch(() => false)) {
      const options = await displayDialog.$$('.presentation-display-option:not(.disabled)')
      // Prefer a 1080p screen — at church that's the projector, and on a recording machine it's
      // the monitor connected for that purpose — falling back to whatever is offered first.
      let choice = options[0]
      for (const option of options) {
        if ((await option.getText()).includes('1920')) choice = option
      }
      const pick = sayDuring('05-display')
      if (!(await choice.getAttribute('class')).includes('selected')) await humanClick(choice)
      await pick.waitFor()
      await slowHumanClick(await displayDialog.$('button*=Use Display & Start'))
    }

    await $('.presenting-badge').waitForExist({ timeout: 15000 })
    if (screenCount() < 2) parkPresentationWindow()
    await hover('.service-item-live-badge')
    await say('06-live')

    const next = sayDuring('07-next')
    await humanClick('button*=Next')
    await browser.pause(1500)
    await pressKey('ArrowRight')
    await browser.pause(1500)
    await pressKey('ArrowRight')
    await next.waitFor()

    await hover('button*=Next')
    await say('08-labels')

    await hover('.preview-panel')
    await say('09-previews')

    const blank = sayDuring('10-blank')
    await humanClick('button*=Blank Screen')
    await browser.pause(2500)
    await pressKey('b')
    await blank.waitFor()

    const background = sayDuring('11-background')
    await humanClick('button*=Background Only')
    await browser.pause(2500)
    await pressKey('g')
    await background.waitFor()

    const lookAhead = sayDuring('12-look-ahead')
    const items = await $$('.service-item')
    await humanClick(items[Math.min(items.length - 1, 6)])
    await browser.pause(2500)
    await humanClick('button*=Next')
    await lookAhead.waitFor()

    await slowHumanClick('button*=Stop Presenting')
    await say('13-stop')

    await humanClick('a[href="#/settings"]')
    await humanClick('.v-list-item*=Remote Control')
    await humanClick('button*=Pair a Device')
    await say('14-remote-intro')

    const pair = sayDuring('15-remote-pair')
    const dialog = await $('.v-dialog')
    await humanClick(await dialog.$('.v-select*=Person'))
    await humanClick(await $('.v-overlay--active .v-list-item'))
    await humanType(await fieldByLabel('Device Name', dialog), "Worship Leader's Phone")
    await humanClick(await dialog.$('.v-select*=Access Level'))
    await humanClick(await $('.v-overlay--active .v-list-item*=Full Control'))
    await pair.waitFor()

    await slowHumanClick('button*=Generate QR Code')
    await $('img[alt="Pairing QR code"]').waitForExist({ timeout: 10000 })
    await say('16-remote-qr')

    await humanClick('button*=Done')
    await say('17-outro')
  },
})
