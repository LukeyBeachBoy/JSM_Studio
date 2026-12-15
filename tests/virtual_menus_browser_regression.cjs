const { adjustField } = require('./adjust_field_helper.cjs')
// Menus (console v2, MenuEditor + MenuEditorMore). Isolated renderer: the mocks
// never reach a controller or the mapper. Proves on the new screens what the
// old editor did: start from nothing (now the Kit's templates), name a menu,
// pick a slice and name it, change the shape and count (grid columns kept), set
// how it opens with player words, and delete it -- and that the catalogue is
// always written to Default (D16), whichever mode is being edited.
const assert = require('node:assert/strict')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    page.setDefaultTimeout(12000)
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      document.hasFocus = () => true
      let content = 'RESET_MAPPINGS\nLEFT_TOUCHPAD_MODE = MOUSE\nRIGHT_TOUCHPAD_MODE = MOUSE\nUNKNOWN_MENU_FUTURE = untouched\n# @layer {"id":"veh","name":"Vehicles","overrides":{"N":"H"}}\n'
      window.electronAPI = {
        getActiveProfile: async () => ({ name: 'Menu test', path: 'profiles-library/Menu test.txt', content }),
        listLibraryProfiles: async () => ['Menu test'], loadLibraryProfile: async () => ({ name: 'Menu test', content }),
        readConfigFile: async () => '', getRuntimeMappingState: async () => ({ mappingEnabled: true, autoloadEnabled: true, controllerNavEnabled: true, firmwareSoundPromptDone: true }),
        saveLibraryProfile: async (name, next) => { content = next; window.__menuSaved = next; return { name } },
        applyProfile: async path => ({ path, mappingEnabled: true }),
      }
      window.telemetry = { onSample: callback => { const emit = () => callback({ activeProfile: 'AppNavigation.txt', devices: [] }); emit(); const timer = setInterval(emit, 150); return () => clearInterval(timer) } }
    })
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1420')
    await page.locator('.app-shell').waitFor({ timeout: 30000 })
    await page.waitForTimeout(1200)
    const go = tab => page.evaluate(detail => window.dispatchEvent(new CustomEvent('jsm:navigate-page', { detail })), tab)
    const save = async () => { await page.evaluate(() => { window.__menuSaved = '' }); await page.keyboard.press('Control+s'); await page.waitForFunction(() => !!window.__menuSaved); return page.evaluate(() => window.__menuSaved) }
    const catalog = text => { const packed = [...text.matchAll(/^VIRTUAL_MENUS = HEX:([a-f0-9]+)/gm)].pop()?.[1]; return packed ? Buffer.from(packed, 'hex').toString('utf8') : '' }
    const typeName = async value => {
      const keyboard = page.locator('[data-text-entry] [role="dialog"]')
      await keyboard.waitFor()
      for (let i = 0; i < 30; i++) await page.keyboard.press('Backspace')
      await page.keyboard.type(value); await page.keyboard.press('Enter')
      await keyboard.waitFor({ state: 'detached' })
    }

    // Edit a mode first: the catalogue must still go to Default (D16).
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('jsm:navigate-page', { detail: 'layers' })))
    await page.locator('[data-mode-id="veh"]').click()
    await go('virtualMenus')
    const menusPage = page.locator('[data-virtual-menus-page]')
    await menusPage.waitFor()
    // Nothing made yet: the Kit's empty state, templates up front (one lead line, no second heading).
    assert.equal(await page.locator('[data-virtual-menus-page][data-empty]').count(), 1)
    assert.match(await menusPage.innerText(), /Hold a button, point at what you want, let go/)
    assert.equal(await menusPage.locator('h2').count(), 0, 'the page header is the only heading')
    assert.equal(await menusPage.getByRole('radio', { name: /Start empty/ }).getAttribute('data-hints'), 'A:Start empty;B:Back')
    assert.deepEqual(await menusPage.getByRole('radio').evaluateAll(els => els.map(el => el.querySelector('b')?.textContent)), ['Weapon wheel', 'Quick wheel', 'Hotbar', 'Start empty'])
    await menusPage.getByRole('radio', { name: /Weapon wheel/ }).click()
    await menusPage.getByRole('heading', { name: 'Weapon wheel', exact: true }).waitFor()
    let text = await save()
    assert.match(catalog(text), /^DEFINE menu1 RADIAL 8 8 0\.2$/m)
    assert.match(catalog(text), /^SOURCE menu1 RSTICK COMMAND NONE ACTIVATION_RELEASE NONE NONE$/m)
    assert.doesNotMatch(text.split('\n').filter(line => line.startsWith('# @layer {')).join('\n'), /VIRTUAL_MENUS/, 'not written into the Vehicles mode')
    assert.match(text, /^UNKNOWN_MENU_FUTURE = untouched$/m)
    assert.match(await menusPage.innerText(), /Tilt the right stick to pick, let go to use/)

    // The preview is the focused control: ◂ ▸ pick the slice.
    const preview = menusPage.locator('[data-menu-preview]')
    await preview.focus()
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight')
    assert.match(await menusPage.getByRole('complementary').innerText(), /Slice 3 of 8/i)
    assert.match(await menusPage.innerText(), /Sends 3/)
    // A opens the binding sheet for the slice (BIND's sheet: When you… / sends).
    const footer = page.locator('.hint-capsule')
    await footer.getByRole('button', { name: 'Change action', exact: true }).click()
    const sheet = page.getByRole('dialog').filter({ hasText: /sends/i }).last()
    await sheet.waitFor()
    assert.match(await sheet.innerText(), /Keyboard key/)
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
    // Y: icon and name. The name is typed on the on-screen keyboard.
    await preview.focus()
    await footer.getByRole('button', { name: 'Icon and name', exact: true }).click()
    const names = page.getByRole('dialog', { name: /Icon and name/ })
    await names.waitFor()
    await names.getByRole('button', { name: /^Name/ }).click()
    await typeName('Grenade')
    await page.keyboard.press('Escape')
    text = await save()
    assert.match(catalog(text), /"label":"Grenade"/)

    // Shape and count: Grid keeps its columns stepper; fewer slices drops the last ones.
    await menusPage.getByRole('radio', { name: /Grid/ }).click()
    const slices = menusPage.getByRole('slider', { name: 'Zones', exact: true })
    await adjustField(slices, 'ArrowLeft')
    const columns = menusPage.getByRole('slider', { name: 'Columns', exact: true })
    await adjustField(columns, 'ArrowLeft', 2)
    text = await save()
    assert.match(catalog(text), /^DEFINE menu1 TOUCH 7 5 0\.2$/m)

    // A saved shrink is final. Growing now adds an empty destination.
    await adjustField(slices, 'ArrowRight')
    const region = index => preview.locator(`[role="button"][aria-label^="menu1:${index}:"]`)
    assert.equal(await region(7).getAttribute('aria-label'), 'menu1:7: Empty')
    await region(7).click()
    await footer.getByRole('button', { name: 'Zone actions', exact: true }).click()
    assert.equal(await menusPage.getByRole('button', { name: 'Delete zone', exact: true }).evaluate(node => node === document.activeElement), true, 'an empty zone skips the disabled Move action')
    await page.keyboard.press('Escape')
    assert.match(await preview.getAttribute('aria-label'), /zone 8 of 8: Empty/)
    const move = async (from, to) => {
      await region(from).click()
      await menusPage.getByRole('button', { name: 'Move to…' }).click()
      const destinations = page.getByRole('dialog', { name: /^Move / })
      await destinations.getByRole('button', { name: new RegExp('^Zone ' + (to + 1) + '\\b') }).click()
      await destinations.waitFor({ state: 'detached' })
      await page.waitForFunction(() => document.activeElement?.hasAttribute('data-menu-preview'))
    }
    await move(2, 7)
    assert.match(await region(2).innerText(), /Empty/)
    await move(7, 1)
    assert.match(await region(7).getAttribute('aria-label'), /Weapon 2$/)
    await move(1, 2)
    await move(7, 1)
    await adjustField(slices, 'ArrowLeft', 2) // The empty zone, then Weapon 7.
    await go('overview'); await go('virtualMenus')
    await adjustField(slices, 'ArrowRight')
    assert.match(await region(6).getAttribute('aria-label'), /Weapon 7$/)
    await region(2).click()
    const removeZone = menusPage.getByRole('button', { name: 'Delete zone', exact: true })
    await removeZone.click()
    const confirmZone = page.getByRole('alertdialog', { name: 'Delete zone?' })
    await confirmZone.waitFor()
    assert.match(await confirmZone.innerText(), /Remove “Grenade” from Weapon wheel/)
    await page.waitForFunction(() => document.activeElement?.textContent === 'Keep zone')
    await page.keyboard.press('Escape')
    await confirmZone.waitFor({ state: 'detached' })
    assert.equal(await slices.getAttribute('aria-valuenow'), '7')
    await removeZone.click()
    await confirmZone.getByRole('button', { name: 'Delete zone', exact: true }).click()
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-menu-preview'))
    assert.match(await preview.getAttribute('aria-label'), /zone 3 of 6: Weapon 4/i)
    text = await save()
    const savedMenu = catalog(text)
    assert.match(savedMenu, /^DEFINE menu1 TOUCH 6 5 0\.2$/m)
    assert.deepEqual([...savedMenu.matchAll(/^ACTION menu1 \d+ (.+)$/gm)].map(match => match[1]), ['1','2','4','5','6','7'])
    assert.doesNotMatch(savedMenu, /Grenade/)
    const display = JSON.parse(savedMenu.match(/^PRESENTATION menu1 (.+)$/m)[1])
    assert.deepEqual(display.actions.map(action => action.label), ['Weapon 1','Weapon 2','Weapon 4','Weapon 5','Weapon 6','Weapon 7'])
    const iconSize = menusPage.getByRole('slider', { name: 'Icon size', exact: true })
    await iconSize.locator('[data-clickable]').click()
    await iconSize.getByRole('textbox').fill('12')
    await iconSize.getByRole('textbox').press('Enter')
    const resizedLook = JSON.parse(catalog(await save()).match(/^PRESENTATION menu1 (.+)$/m)[1]).placement
    assert.deepEqual(resizedLook, { ...display.placement, iconSize: 12 })

    const deleteSelected = async type => {
      const name = 'Delete ' + type
      await menusPage.getByRole('button', { name, exact: true }).click()
      await page.getByRole('alertdialog').getByRole('button', { name, exact: true }).click()
      await page.waitForFunction(() => document.activeElement?.hasAttribute('data-menu-preview'))
    }
    await preview.getByRole('button', { name: 'menu1:0: Weapon 1', exact: true }).click()
    await deleteSelected('zone')
    assert.match(await preview.getAttribute('aria-label'), /zone 1 of 5: Weapon 2/i)
    await menusPage.getByRole('radio', { name: /^Hotbar/ }).click()
    await preview.getByRole('button', { name: 'menu1:4: Weapon 7', exact: true }).click()
    await deleteSelected('slot')
    assert.match(await preview.getAttribute('aria-label'), /slot 4 of 4: Weapon 6/i)
    await adjustField(menusPage.getByRole('slider', { name: 'Slots', exact: true }), 'ArrowLeft', 3)
    assert.equal(await menusPage.getByRole('button', { name: 'Delete slot' }).isDisabled(), true)
    await menusPage.getByRole('radio', { name: /^Wheel/ }).click()
    assert.equal(await menusPage.getByRole('button', { name: 'Delete slice' }).isDisabled(), true)
    await menusPage.getByRole('button', { name: /^More/ }).click()
    await page.getByRole('switch', { name: /^Centre action/ }).click()
    await page.keyboard.press('Escape')
    await preview.getByRole('button', { name: 'menu1:2: Holster', exact: true }).click()
    await deleteSelected('centre action')
    const wheel = catalog(await save())
    assert.match(wheel, /^DEFINE menu1 RADIAL 2 1 /m)
    assert.doesNotMatch(wheel, /^ACTION menu1 0 /m)

    // Opened by: its own page. How it opens is a row of cards; only the rows that
    // apply to that choice are shown; the opener is pressed or picked.
    await menusPage.getByRole('button', { name: /Opened by/ }).click()
    const details = page.getByRole('dialog', { name: /Opened by$/ })
    await details.waitFor()
    const opens = details.getByRole('radiogroup', { name: 'How it opens' })
    assert.equal(await opens.getByRole('radio', { name: /From a button/ }).getAttribute('aria-checked'), 'true')
    assert.equal(await details.getByRole('button', { name: /^Opener/ }).count(), 0, 'no opener row until the menu has an opener')
    await opens.getByRole('radio', { name: /While held/ }).click()
    await details.getByRole('button', { name: /^Opener/ }).click()
    const capture = page.getByRole('dialog', { name: /Opener$/ })
    await capture.waitFor()
    await capture.locator('[role="option"]:has(svg[data-glyph="R"])').click()
    await capture.waitFor({ state: 'detached' })
    const picks = details.getByRole('listbox', { name: 'When it picks' })
    assert.equal(await details.getByRole('button', { name: /^Confirm button/ }).count(), 0, 'no confirm row until it picks on a press')
    await adjustField(picks, 'ArrowRight')
    assert.match(await picks.innerText(), /On a press/)
    assert.equal(await details.getByRole('button', { name: /^Confirm button/ }).count(), 1, 'confirm applies when it picks on a press')
    text = await save()
    assert.match(catalog(text), /^SOURCE menu1 RSTICK HOLD R CLICK NONE NONE$/m)
    await page.keyboard.press('Escape'); await details.waitFor({ state: 'detached' })
    // More: its own page; renames the menu and deletes it in place.
    await menusPage.getByRole('button', { name: /^More/ }).click()
    const more = page.getByRole('dialog', { name: /More$/ })
    await more.waitFor()
    await more.getByRole('button', { name: /^Menu name/ }).click()
    await typeName('Guns')
    await more.getByRole('button', { name: /Delete this menu/ }).click()
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-keep'))
    await page.keyboard.press('Escape')
    await more.getByRole('button', { name: /Delete this menu/ }).click()
    await more.getByRole('alertdialog').getByRole('button', { name: 'Delete Guns' }).click()
    await more.waitFor({ state: 'detached' })
    await page.locator('[data-virtual-menus-page][data-empty]').waitFor()
    text = await save()
    assert.equal(catalog(text).trim(), '')
    assert.deepEqual(errors, [])
    console.log('PASS: menu creation and editing, first/middle/last option deletion, centre removal, minimum counts, focus and saved option order')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exit(1) })
