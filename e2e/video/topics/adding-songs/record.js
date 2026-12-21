import { recordTopic, humanClick, slowHumanClick, humanType, humanPaste, hover, fieldByLabel } from '../../lib/recorder.js'
import { seedSampleData } from '../../../helpers/seedSampleData.js'

// Adding a new song: details, two lyric blocks, the default arrangement, save. The song is
// "Joyful, Joyful, We Adore Thee" (Henry van Dyke, 1907 — public domain), chosen because it
// isn't in the sample library. Narration in script.json.

const VERSE_1 = `Joyful, joyful, we adore Thee,
God of glory, Lord of love;
Hearts unfold like flowers before Thee,
Opening to the sun above.`

const VERSE_2 = `All Thy works with joy surround Thee,
Earth and heav'n reflect Thy rays,
Stars and angels sing around Thee,
Center of unbroken praise.`

async function addBlock(name, text, { typeIt }) {
  await humanClick('button*=Add Block')
  const block = (await $$('.lyric-block')).at(-1)
  await humanType(await block.$('.block-label-field input'), name, { replace: true })
  const lyrics = await block.$('.block-text-field textarea')
  if (typeIt) await humanType(lyrics, text, { charMs: 30 })
  else await humanPaste(lyrics, text)
}

recordTopic('Adding songs', {
  setup: seedSampleData,

  async run({ say, sayDuring }) {
    await say('01-intro')

    await humanClick('a[href="#/library/songs"]')
    await say('02-library')

    await slowHumanClick('button*=New Song')
    await say('03-new')

    const details = sayDuring('04-details')
    await humanType(await fieldByLabel('Song Title'), 'Joyful, Joyful, We Adore Thee', { replace: true })
    await humanType(await fieldByLabel('Author'), 'Henry van Dyke')
    await hover(await fieldByLabel('CCLI Number'))
    await details.waitFor()

    await hover('button*=Add Block')
    await say('05-lyrics-intro')

    const verse1 = sayDuring('06-verse-1')
    await addBlock('Verse 1', VERSE_1, { typeIt: true })
    await verse1.waitFor()

    const verse2 = sayDuring('07-verse-2')
    await addBlock('Verse 2', VERSE_2, { typeIt: false })
    await verse2.waitFor()

    const arrangement = sayDuring('08-arrangement')
    await humanClick(await $('.block-option*=Verse 1'))
    await humanClick(await $('.block-option*=Verse 2'))
    await arrangement.waitFor()

    await slowHumanClick('button*=Save')
    await say('09-save')

    await humanClick('a[href="#/library/songs"]')
    await hover(await $('//*[normalize-space(text())="Joyful, Joyful, We Adore Thee"]'))
    await say('10-in-library')

    await say('11-outro')
  },
})
