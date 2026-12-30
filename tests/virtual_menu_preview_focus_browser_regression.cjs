// Isolated renderer with simulated native stick telemetry. No physical output.
// Menus (console v2, MenuEditor): the menu at full size is one focused control.
// Pointing a stick picks a slice at any angle, ◂ ▸ walk every slice of every
// shape and wrap, letting the stick go back picks a wheel's centre action, A
// opens the slice's binding sheet and B hands focus back to the preview; the
// page fits from wide to narrow windows.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    page.setDefaultTimeout(12000)
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.addLocatorHandler(page.getByRole('dialog', { name: 'Controller power-on sound', exact: true }), async () => {
      await page.getByRole('button', { name: 'Keep them', exact: true }).click()
    })
    await page.addInitScript(() => {
      document.hasFocus = () => true
      for (const [key, value] of Object.entries({ width: 2560, availWidth: 2560, height: 1440, availHeight: 1440 })) Object.defineProperty(window.screen, key, { value, configurable: true })
      let content = 'RESET_MAPPINGS\nLEFT_TOUCHPAD_MODE = MOUSE\nRIGHT_TOUCHPAD_MODE = MOUSE\n'
      window.electronAPI = {
        getActiveProfile: async () => ({ name: 'Menu test', path: 'profiles-library/Menu test.txt', content }),
        listLibraryProfiles: async () => ['Menu test'], loadLibraryProfile: async () => ({ name: 'Menu test', content }),
        readConfigFile: async () => '', getRuntimeMappingState: async () => ({ mappingEnabled: true, autoloadEnabled: true, controllerNavEnabled: true, firmwareSoundPromptDone: true }),
        saveLibraryProfile: async (name, next) => { content = next; return { name } },
        applyProfile: async (path, text) => { window.__applied = text; return { path, mappingEnabled: true } },
      }
      window.__menuStick = { x: 0, y: 0 }
      window.__menuLeftStick = { x: 0, y: 0 }
      window.__menuButtons = 0
      window.telemetry = { onSample: callback => {
        const emit = () => callback({ activeProfile: 'AppNavigation.txt', devices: [{ handle: 1, type: 24, status: { buttons: window.__menuButtons, leftStick: window.__menuLeftStick, rightStick: window.__menuStick, triggers: { left: 0, right: 0 }, gyro: { x: 0, y: 0, z: 0 } } }] })
        emit(); const timer = setInterval(emit, 100); return () => clearInterval(timer)
      } }
    })
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1420')
    await page.locator('.app-shell').waitFor({ timeout: 30000 })
    await page.waitForTimeout(1000)
    const resume = page.locator('[data-home-continue]')
    if (await resume.isVisible()) await resume.click()
    await page.getByRole('button', { name: 'Menus', exact: true }).first().click()
    const editor = page.locator('[data-virtual-menus-page]')
    await page.locator('[data-virtual-menus-page][data-empty]').waitFor()
    await editor.getByRole('radio', { name: /Weapon wheel/ }).click()
    await editor.getByRole('heading', { name: 'Weapon wheel', exact: true }).waitFor()
    assert.equal(await page.locator('[data-subpage]').count(), 0, 'the menu editor is the page itself')
    const preview = editor.locator('[data-menu-preview]')
    const slot = () => preview.getAttribute('aria-label')

    const size = editor.getByRole('slider', { name: 'Size', exact: true })
    await size.locator('[data-clickable]').click()
    await size.getByRole('textbox').fill('1600')
    await size.getByRole('textbox').press('Enter')
    assert.equal(await size.getAttribute('aria-valuenow'), '1600')
    assert.equal(await preview.getByText('Weapon 1', { exact: true }).count(), 1, 'fitting the largest wheel preserves its names')
    const show = editor.getByRole('button', { name: /Show in game/ }).last()
    await show.click()
    await page.waitForFunction(() => window.__applied?.includes('VIRTUAL_MENUS = HEX:'))
    const packed = (await page.evaluate(() => window.__applied)).match(/VIRTUAL_MENUS = HEX:([0-9a-f]+)/i)[1]
    assert.match(Buffer.from(packed, 'hex').toString(), /"size":1600/, 'Show in game uses the unsaved size')
    await page.locator('.test-banner__stop').click()
    await page.locator('.test-banner__stop').waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Menus', exact: true }).click()

    for (const shape of ['Wheel', 'Grid', 'Hotbar']) {
      await editor.getByRole('radio', { name: new RegExp(`^${shape}`) }).click()
      assert.equal(await preview.getByText('Weapon 1', { exact: true }).count(), 1, shape + ' preserves names')
      await preview.focus()
      const count = 8
      if (shape === 'Wheel') {
        // Continuous angles, diagonals included, pick directly, with either stick.
        for (const stick of ['__menuLeftStick', '__menuStick']) {
          for (let index = 0; index < count; index++) {
            await page.evaluate(({ stick, index, count }) => { const angle = index * 2 * Math.PI / count; window[stick] = { x: Math.sin(angle), y: Math.cos(angle) } }, { stick, index, count })
            await page.waitForTimeout(220)
            assert.match(await slot(), new RegExp(`slice ${index + 1} of ${count}`), `${stick} picks slice ${index + 1}`)
          }
          await page.evaluate(stick => { window[stick] = { x: 0, y: 0 } }, stick)
          await page.waitForTimeout(150)
        }
        assert.equal(await preview.evaluate(node => node === document.activeElement), true, 'the stick never moves focus off the preview')
      }
      // The arrows move to the slice that way on the drawing (at an edge they let
      // focus out of the preview instead of wrapping): every slice is reachable
      // from every other with them.
      const current = async () => (await slot()).match(/(?:slice|zone|slot) (\d+)/)?.[1]
      const seen = new Set([await current()])
      const queue = [...seen]
      while (queue.length) {
        const from = queue.shift()
        for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown']) {
          await preview.evaluate((node, index) => [...node.querySelectorAll('[role="button"][aria-label]')].find(region => region.getAttribute('aria-label').split(':')[1] === String(index))?.click(), Number(from) - 1)
          // A click on a slice also opens its sheet (A on the preview); close it again.
          const opened = page.getByRole('dialog').filter({ hasText: /sends/i }).last()
          if (await opened.isVisible().catch(() => false)) { await page.keyboard.press('Escape'); await opened.waitFor({ state: 'detached' }) }
          await preview.focus()
          await page.keyboard.press(key)
          if (!(await preview.evaluate(node => node === document.activeElement))) continue
          const to = await current()
          if (!seen.has(to)) { seen.add(to); queue.push(to) }
        }
      }
      assert.equal(seen.size, count, `${shape}: every slice reachable with the arrows`)
      await preview.focus()
      // A opens the slice's binding sheet; closing it hands focus back to the preview.
      await page.keyboard.press('Enter')
      const sheet = page.getByRole('dialog').filter({ hasText: /sends/i }).last()
      await sheet.waitFor()
      await page.keyboard.press('Escape')
      await sheet.waitFor({ state: 'detached' })
      await page.waitForFunction(() => document.activeElement?.hasAttribute('data-menu-preview'))
    }

    // A wheel's centre action: letting the stick back to the middle picks it.
    await editor.getByRole('radio', { name: /^Wheel/ }).click()
    await editor.getByRole('button', { name: /^More/ }).click()
    const details = page.getByRole('dialog', { name: /More$/ })
    await details.getByRole('switch', { name: /Centre action/ }).click()
    await page.keyboard.press('Escape')
    await details.waitFor({ state: 'detached' })
    await preview.focus()
    await page.evaluate(() => { window.__menuLeftStick = { x: 1, y: 0 } })
    await page.waitForTimeout(220)
    await page.evaluate(() => { window.__menuLeftStick = { x: 0, y: 0 } })
    await page.waitForTimeout(220)
    assert.match(await slot(), /centre: Holster/, 'returning the stick picks the centre action')
    assert.match(await editor.getByRole('complementary').innerText(), /Centre action/i)

    fs.mkdirSync(path.resolve(__dirname, '../tmp/parity-verification'), { recursive: true })
    for (const [width, height] of [[1440, 900], [900, 600], [800, 600], [480, 740]]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(200)
      assert.equal(await page.evaluate(() => { const pane = document.querySelector('.shell-scroll'); return pane.scrollWidth > pane.clientWidth + 1 }), false, `editor fits ${width}`)
      await page.screenshot({ path: path.resolve(__dirname, `../tmp/parity-verification/menu-layout-${width}.png`) })
    }
    await page.setViewportSize({ width: 900, height: 600 })
    const railItem = editor.locator('[data-menu-id="menu1"]')
    const padBits = { Down: 1, Right: 3, A: 12, B: 13, X: 14, Y: 15 }
    const press = async button => {
      await page.evaluate(mask => { window.__menuButtons = mask }, 2 ** padBits[button])
      await page.waitForTimeout(150)
      await page.evaluate(() => { window.__menuButtons = 0 })
      await page.waitForTimeout(150)
    }
    const focused = locator => locator.evaluate(node => node === document.activeElement)
    const footer = page.locator('.hint-capsule')
    await railItem.focus()
    await press('A')
    await page.evaluate(() => { window.__menuLeftStick = { x: 1, y: 0 } })
    await page.waitForTimeout(200)
    assert.match(await slot(), /slice 3 of 8: Weapon 3/)
    await press('X')
    await page.waitForTimeout(450)
    const wheelMove = editor.getByRole('region', { name: 'Slice 3 of 8' }).getByRole('button', { name: 'Move or swap…' })
    assert.equal(await focused(wheelMove), true, 'holding the stick through X keeps focus on Move')
    await page.evaluate(() => { window.__menuLeftStick = { x: 0, y: 0 } })
    await page.waitForTimeout(150)
    await press('B')
    assert.equal(await focused(preview), true)
    assert.match(await slot(), /slice 3 of 8: Weapon 3/, 'releasing the stick inside the card preserves its slice')
    await editor.getByRole('radio', { name: /^Grid/ }).click()
    for (const [width, height, across, zone] of [[1440, 1000, 3, 5], [900, 600, 2, 3]]) {
      await page.setViewportSize({ width, height })
      const columns = editor.getByRole('slider', { name: 'Columns' })
      await columns.focus()
      await columns.press('Enter')
      // Set up a multi-row grid; all steps from the menu rail use controller telemetry.
      const delta = across - Number(await columns.getAttribute('aria-valuenow'))
      for (let n = 0; n < Math.abs(delta); n++) await columns.press(delta < 0 ? 'ArrowLeft' : 'ArrowRight')
      assert.equal(await columns.getAttribute('aria-valuenow'), String(across))
      await preview.getByRole('button', { name: /^menu1:0:/ }).click()
      await railItem.focus()
      await press('A')
      await press('Down')
      if (across === 3) await press('Right')
      const card = editor.getByRole('region', { name: `Zone ${zone} of 8`, exact: true })
      assert.match(await card.innerText(), new RegExp('Weapon ' + zone))
      await card.getByRole('button', { name: /^(Change|Add) icon/ }).waitFor()
      await card.getByRole('button', { name: 'Rename', exact: true }).waitFor()
      await card.getByRole('button', { name: /Change action/ }).waitFor()
      // The inspector is beside the grid. Y reaches the icon without crossing other zones.
      await press('Y')
      const names = page.getByRole('dialog', { name: /Icon and name/ })
      await names.waitFor()
      assert.equal(await focused(names.getByRole('button', { name: /^Icon/ })), true)
      await press('A')
      const icons = page.locator('[data-icon-grid]')
      await icons.locator('button:focus').waitFor()
      await press('Right')
      const chosen = await icons.locator('button:focus').getAttribute('data-icon')
      assert.ok(chosen)
      await press('A')
      await names.waitFor()
      await press('B')
      assert.equal(await focused(preview), true)
      assert.match(await slot(), new RegExp('zone ' + zone + ' of 8: Weapon ' + zone))
      await press('Y'); await press('A')
      await icons.locator('button:focus').waitFor()
      assert.equal(await icons.locator('button[aria-pressed=true]').getAttribute('data-icon'), chosen)
      await press('B'); await press('B')
      assert.equal(await focused(preview), true)
      for (const [label, glyph] of [['Change action', 'S'], ['Zone actions', 'W'], ['Icon and name', 'N']]) {
        await footer.getByRole('button', { name: label, exact: true }).locator(`[data-glyph="${glyph}"]`).waitFor()
      }
      await press('X')
      const move = card.getByRole('button', { name: 'Move or swap…' })
      const remove = card.getByRole('button', { name: 'Delete zone' })
      assert.equal(await focused(move), true)
      await page.screenshot({ path: path.resolve(__dirname, `../tmp/parity-verification/zone-actions-${width}.png`) })
      await press('A')
      const destinations = page.getByRole('dialog', { name: 'Move or swap Weapon ' + zone })
      await destinations.waitFor()
      await press('B')
      assert.equal(await focused(move), true)
      await press('Right')
      assert.equal(await focused(remove), true)
      await press('A')
      const deletion = page.getByRole('alertdialog', { name: 'Delete zone?' })
      assert.match(await deletion.innerText(), new RegExp('Remove “Weapon ' + zone + '”'))
      await press('B')
      assert.equal(await focused(remove), true)
      await press('B')
      assert.equal(await focused(preview), true)
      assert.match(await slot(), new RegExp('zone ' + zone + ' of 8: Weapon ' + zone))
    }
    // Commit both operations with the controller, and check the neighboring items.
    await press('X'); await press('A'); await press('A')
    assert.match(await slot(), /zone 1 of 8: Weapon 3/)
    assert.match(await preview.getByRole('button', { name: /^menu1:2:/ }).getAttribute('aria-label'), /Weapon 1$/)
    await press('X'); await press('Right'); await press('A'); await press('Down'); await press('A')
    assert.match(await slot(), /zone 1 of 7: Weapon 2/)
    assert.equal(await preview.getByRole('button', { name: /: Weapon 3$/ }).count(), 0)
    assert.equal(await focused(preview), true)
    await editor.getByRole('radio', { name: /^Hotbar/ }).click()
    await railItem.focus()
    await press('A'); await press('Right'); await press('X')
    const barMove = editor.getByRole('region', { name: 'Slot 2 of 7' }).getByRole('button', { name: 'Move or swap…' })
    assert.equal(await focused(barMove), true)
    await press('B')
    assert.match(await slot(), /slot 2 of 7: Weapon 1/)
    const chip = editor.getByRole('button', { name: 'Actions for Weapon wheel' })
    await chip.click()
    await page.getByRole('menuitem', { name: 'Delete…' }).click()
    const confirm = page.getByRole('alertdialog', { name: 'Delete Weapon wheel?' })
    await confirm.waitFor()
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-keep'))
    for (const [width, height] of [[1440, 900], [900, 600]]) {
      await page.setViewportSize({ width, height })
      await confirm.screenshot({ path: path.resolve(__dirname, `../tmp/parity-verification/menu-delete-${width}.png`) })
    }
    await page.keyboard.press('Escape')
    await confirm.waitFor({ state: 'detached' })
    await railItem.focus()
    const pad = button => page.evaluate(button => window.dispatchEvent(new CustomEvent('jsm:pad-press', { detail: { button } })), button)
    await pad('Y')
    await page.getByRole('menuitem', { name: 'Delete…' }).waitFor()
    const waitForItem = name => page.waitForFunction(label => document.activeElement?.getAttribute('role') === 'menuitem' && document.activeElement.textContent.trim() === label, name)
    await waitForItem('Show in game')
    await page.keyboard.press('ArrowDown')
    await waitForItem('Rename')
    await page.keyboard.press('ArrowDown')
    await waitForItem('Delete…')
    await pad('A')
    await confirm.waitFor()
    await page.waitForFunction(() => document.activeElement?.hasAttribute('data-keep'))
    await page.keyboard.press('ArrowDown')
    assert.equal(await confirm.locator('[data-delete]').evaluate(node => node === document.activeElement), true)
    await pad('A')
    await editor.getByRole('radio', { name: /Weapon wheel/ }).waitFor()
    assert.equal(await railItem.count(), 0)
    assert.deepEqual(errors, [])
    console.log('Menu layout and preview focus regression passed')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exit(1) })
