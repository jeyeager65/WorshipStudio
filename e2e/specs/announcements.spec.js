describe('Announcements (bulletin)', () => {
  it('adds, lists, and deletes an announcement against the real Tauri backend', async () => {
    // First launch on a fresh (or pre-existing-but-never-flagged) profile redirects to the
    // setup wizard (App.vue) — see smoke.spec.js's identical guard.
    const skipLink = await $('button*=Skip setup')
    if (await skipLink.isExisting()) await skipLink.click()

    const navLink = await $('a[href="#/announcements"]')
    await navLink.waitForExist({ timeout: 15000 })
    await navLink.click()

    const heading = await $('h1*=Announcements')
    await heading.waitForExist({ timeout: 10000 })

    const addBtn = await $('.toolbar-actions').$('button*=Add')
    await addBtn.waitForClickable({ timeout: 10000 })
    await addBtn.click()

    const dialog = await $('.v-dialog')
    await dialog.waitForExist({ timeout: 10000 })

    const textField = await dialog.$('textarea')
    await textField.waitForExist({ timeout: 10000 })
    await textField.setValue('E2E test announcement')

    // Defaults to Upcoming, which needs a date before it can save — a future one, since an event
    // whose date has passed isn't listed. Native
    // <input type="date"> fields don't behave like text inputs under setValue() — WebdriverIO's
    // keystrokes land in whichever date *segment* has focus rather than replacing the whole
    // value (see planning-ahead.spec.js's identical note) — setting .value directly and
    // dispatching input/change is the reliable way to drive this control.
    const dateField = await dialog.$('input[type="date"]')
    await dateField.waitForExist({ timeout: 5000 })
    await browser.execute(
      (el, value) => {
        el.value = value
        el.dispatchEvent(new Event('input', { bubbles: true }))
        el.dispatchEvent(new Event('change', { bubbles: true }))
      },
      dateField,
      new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    )

    const saveBtn = await dialog.$('button*=Save')
    await saveBtn.waitForClickable({ timeout: 5000 })
    await saveBtn.click()

    const listedText = await $('.entry-text*=E2E test announcement')
    await listedText.waitForExist({ timeout: 10000 })
    await expect(listedText).toBeExisting()

    // Off the bulletin first: deleting is only offered there (and inside the edit form).
    const takeOffBtn = await $('button*=Take off')
    await takeOffBtn.waitForClickable({ timeout: 10000 })
    await takeOffBtn.click()
    // An event with Sundays still to come offers those first.
    const untilPutBack = await $('.v-list-item*=Until I put it back')
    await untilPutBack.waitForClickable({ timeout: 5000 })
    await untilPutBack.click()
    const deleteBtn = await $('[data-section="taken-off"]').$('button[aria-label="Delete"]')
    await deleteBtn.waitForClickable({ timeout: 10000 })
    await deleteBtn.click()
    const confirmBtn = await $('.v-dialog').$('button*=Delete')
    await confirmBtn.waitForClickable({ timeout: 5000 })
    await confirmBtn.click()

    await listedText.waitForExist({ timeout: 10000, reverse: true })
  })
})
