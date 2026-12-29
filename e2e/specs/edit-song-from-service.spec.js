import { seedSampleData } from '../helpers/seedSampleData.js'

const LONG_LINE = 'but the deepest stroke that pierced him was the stroke that Justice gave'

describe('Edit Song from a service', () => {
  it('previews the slide, points out a line that shrinks it, and returns to the same song', async () => {
    const { servicesNav } = await seedSampleData()
    await servicesNav.click()
    const card = await $('.service-card*=The Good Shepherd')
    await card.waitForClickable({ timeout: 10000 })
    await card.click()

    const song = await $('.service-item*=Come Thou Fount')
    await song.waitForExist({ timeout: 15000 })
    await song.scrollIntoView()
    await song.click()
    await $('.slide-row').waitForExist({ timeout: 10000 })
    await $('button*=Edit Song').click()

    const back = await $('.back-button')
    await back.waitForExist({ timeout: 10000 })
    await expect(back).toHaveText('Back to Service', { containing: true })

    // The slide is drawn in the preview, not just laid out empty.
    const slideText = await $('.preview-panel .slide-text')
    await slideText.waitForExist({ timeout: 15000 })
    const fontSize = async () => parseFloat((await slideText.getCSSProperty('font-size')).value)

    const lyrics = await $('.lyric-block textarea')
    // setValue adds to what's already in this field instead of replacing it.
    const replaceLyrics = async (text) => {
      await lyrics.click()
      await browser.keys(['Control', 'a'])
      await lyrics.addValue(text)
      await expect(lyrics).toHaveValue(text)
    }
    const note = await $('.lyric-block .long-lines')
    await lyrics.scrollIntoView({ block: 'center' })
    await replaceLyrics(`${LONG_LINE}\na second line\na third line`)
    await note.waitForExist({ timeout: 5000 })
    await expect(note).toHaveText(LONG_LINE, { containing: true })
    const sizeWithLongLine = await fontSize()

    await replaceLyrics(`${LONG_LINE.replace('him was', 'him\nwas')}\na second line\na third line`)
    await note.waitForExist({ timeout: 5000, reverse: true })
    await browser.waitUntil(async () => (await fontSize()) > sizeWithLongLine * 1.25, {
      timeout: 5000,
      timeoutMsg: 'splitting the long line did not make the preview text bigger',
    })

    await back.click()
    const save = await $('button*=Save & Leave')
    await save.waitForClickable({ timeout: 5000 })
    await save.click()

    const title = await $('.editor-title')
    await title.waitForExist({ timeout: 15000 })
    await expect(title).toHaveText('Come Thou Fount', { containing: true })
    await expect(await $('.slide-row')).toHaveText('was the stroke that Justice gave', {
      containing: true,
    })
  })
})
