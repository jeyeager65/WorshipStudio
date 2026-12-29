describe('Assignments', () => {
  // Fields are found by their own label or button rather than by position on the page: adding a
  // category brings a whole new set of fields into view, so "the second input" changes meaning
  // partway through.
  const roleBlock = (name) =>
    $(
      `//article[contains(@class, "role-block")][.//div[contains(@class, "role-title")][normalize-space()="${name}"]]`,
    )

  const fieldLabelled = async (label, scope = '') => {
    const el = await $(
      `${scope}//div[contains(concat(" ", @class, " "), " v-input ")][.//label[normalize-space()="${label}"]]//input`,
    )
    await el.waitForDisplayed({ timeout: 10000 })
    return el
  }

  // Vuetify keeps a closing menu in the page while it fades, so wait for it to go before the next
  // one opens — otherwise its options can be mistaken for the new menu's.
  const chooseFrom = async (select, optionText) => {
    await select.scrollIntoView({ block: 'center' })
    await select.click()
    const option = await $('.v-menu.v-overlay--active').$(`.v-list-item*=${optionText}`)
    await option.waitForClickable({ timeout: 10000 })
    await option.click()
    await $('.v-menu.v-overlay--active').waitForExist({ timeout: 10000, reverse: true })
  }

  const saveAndWait = async () => {
    const saveBtn = await $('button*=Save')
    await saveBtn.waitForClickable({ timeout: 15000 })
    await saveBtn.click()
    await saveBtn.waitForEnabled({ timeout: 10000, reverse: true })
  }

  const openAssignments = async () => {
    const link = await $('a*=Assignments')
    await link.waitForClickable({ timeout: 15000 })
    await link.click()
    await $('h1=Assignments').waitForDisplayed({ timeout: 10000 })
  }

  it('adds roles and a person, flags a double-booking, and keeps the roster after saving', async () => {
    // First launch on a fresh (or pre-existing-but-never-flagged) profile redirects to the
    // setup wizard (App.vue) — see smoke.spec.js's identical guard.
    const skipLink = await $('button*=Skip setup')
    if (await skipLink.isExisting()) await skipLink.click()

    // Two roles to assign against, in a category of their own.
    const rolesNav = await $('a[href="#/roles"]')
    await rolesNav.waitForClickable({ timeout: 15000 })
    await rolesNav.click()

    const newCategory = await fieldLabelled('New category')
    await newCategory.setValue('E2E Test')
    const addCategoryBtn = await $('button[aria-label="Add role category"]')
    await addCategoryBtn.waitForClickable({ timeout: 5000 })
    await addCategoryBtn.click()
    const category = await $('.category-item*=E2E Test')
    await category.waitForClickable({ timeout: 10000 })
    await category.click()
    await $('.role-editor').$('h3=E2E Test').waitForDisplayed({ timeout: 10000 })

    for (const role of ['E2E Piano', 'E2E Vocals']) {
      const newRole = await fieldLabelled('New role')
      await newRole.setValue(role)
      const addRoleBtn = await $('.role-add-row button')
      await addRoleBtn.waitForClickable({ timeout: 5000 })
      await addRoleBtn.click()
      await $(`.role-row*=${role}`).waitForExist({ timeout: 10000 })
    }

    // A fresh service to open the assignments from.
    const homeNav = await $('a[href="#/"]')
    await homeNav.click()
    const createLink = await $('a*=Create Service')
    await createLink.waitForClickable({ timeout: 10000 })
    await createLink.click()
    const submit = await $('button*=Create & Open Service')
    await submit.waitForClickable({ timeout: 10000 })
    await submit.click()

    // A freshly created service is a draft (unsaved) until Save is pressed — save it first so
    // navigating to Assignments doesn't hit the "unsaved changes" confirm dialog.
    await saveAndWait()
    await openAssignments()

    const newPersonBtn = await $('button*=New Person')
    await newPersonBtn.waitForClickable({ timeout: 10000 })
    await newPersonBtn.click()
    const inDialog = '//div[contains(@class, "person-dialog-card")]'
    const firstName = await fieldLabelled('First Name', inDialog)
    await firstName.setValue('Ashley')
    const lastName = await fieldLabelled('Last Name', inDialog)
    await lastName.setValue('E2ETest')
    const savePersonBtn = await $('button*=Save Person')
    await savePersonBtn.click()
    await $('.person-dialog-card').waitForDisplayed({ timeout: 10000, reverse: true })

    const addRoleSelect = await $('.assignments-sidebar .v-select')
    for (const role of ['E2E Piano', 'E2E Vocals']) {
      await chooseFrom(addRoleSelect, role)
      await roleBlock(role).waitForExist({ timeout: 10000 })
    }

    // One role is fine; the second is a real double-booking, which should be flagged on both.
    await chooseFrom(await roleBlock('E2E Piano').$('.v-select'), 'Ashley E2ETest')
    await expect($('.v-chip*=CONFLICT')).not.toBeExisting()
    await chooseFrom(await roleBlock('E2E Vocals').$('.v-select'), 'Ashley E2ETest')
    await $('div*=Double-booking to review').waitForExist({ timeout: 10000 })
    for (const role of ['E2E Piano', 'E2E Vocals']) {
      await expect(roleBlock(role).$('.v-chip*=CONFLICT')).toBeExisting()
    }

    // Sharing hands the draft to whatever mail program the computer has, so stop short of that:
    // the dialog should name the assigned person as having no email address, and then close.
    const shareBtn = await $('button*=Share Assignments')
    await shareBtn.waitForClickable({ timeout: 10000 })
    await shareBtn.click()
    await $('.share-dialog').$('.v-alert*=Ashley E2ETest').waitForDisplayed({ timeout: 10000 })
    const closeShareBtn = await $('.share-dialog button[aria-label="Close"]')
    await closeShareBtn.click()
    await $('.share-dialog').waitForDisplayed({ timeout: 10000, reverse: true })

    // Saved, left and reopened, the roster is still there.
    await saveAndWait()
    const backLink = await $('a*=Back to Service')
    await backLink.waitForClickable({ timeout: 10000 })
    await backLink.click()
    await openAssignments()
    for (const role of ['E2E Piano', 'E2E Vocals']) {
      await expect(roleBlock(role).$('.v-select')).toHaveText(
        expect.stringContaining('Ashley E2ETest'),
      )
    }
  })
})
