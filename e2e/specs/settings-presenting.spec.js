describe('Settings — Presenting', () => {
  const openSection = async () => {
    const settingsNav = await $('a[href="#/settings"]')
    await settingsNav.waitForClickable({ timeout: 15000 })
    await settingsNav.click()
    const section = await $('.v-list-item*=Presenting')
    await section.waitForClickable({ timeout: 10000 })
    await section.click()
    const toggle = await $('input[aria-label="Add a blank slide between service items"]')
    await toggle.waitForExist({ timeout: 10000 })
    return toggle
  }

  it('turns off blanks between items, saves, and it persists after navigating away and back', async () => {
    const skipLink = await $('button*=Skip setup')
    if (await skipLink.isExisting()) await skipLink.click()

    const toggle = await openSection()
    await expect(toggle).toBeSelected()
    await toggle.click()

    const saveBtn = await $('button*=Save')
    await saveBtn.waitForClickable({ timeout: 10000 })
    await saveBtn.click()

    const servicesNav = await $('a[href="#/"]')
    await servicesNav.waitForClickable({ timeout: 10000 })
    await servicesNav.click()

    await expect(await openSection()).not.toBeSelected()
  })
})
