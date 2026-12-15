const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const output = process.env.JSM_SCOPE_OUTPUT || path.resolve(__dirname, '../tmp/azeron-overview')
  const sourceFixture = process.env.JSM_SCOPE_PROFILE
    ? fs.readFileSync(process.env.JSM_SCOPE_PROFILE, 'utf8')
    : 'S = SPACE\nZL_MODE = X_LT\nZR_MODE = X_RT\n# @controller type-25 JOY1 = LCONTROL\n# @controller type-25 JOY2 = LSHIFT\n# @controller type-24 TOUCH = GYRO_ON\n'
  const profileName = process.env.JSM_SCOPE_PROFILE ? path.basename(process.env.JSM_SCOPE_PROFILE, '.txt') : 'Scope test fixture'
  fs.mkdirSync(output, { recursive: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => localStorage.setItem('jsm.editingController', ''))
    await page.route('**/src/platform/desktopBridge.ts*', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()) + `
        const scopeSource = ${JSON.stringify(sourceFixture)};
        const scopeName = ${JSON.stringify(profileName)};
        window.__scopeWrites = 0; window.__azeronConnected = true; window.__standardConnected = false;
        desktopBridge.listLibraryProfiles = async () => [scopeName];
        desktopBridge.getActiveProfile = async () => ({name:scopeName,path:'profiles-library/'+scopeName+'.txt',content:scopeSource});
        desktopBridge.loadLibraryProfile = async () => ({name:scopeName,content:scopeSource});
        desktopBridge.saveLibraryProfile = async () => {window.__scopeWrites++;return {name:scopeName};};
        desktopBridge.listGlobalChords = async () => [];
        const scopeSubscribe = desktopBridge.onTelemetrySample;
        desktopBridge.onTelemetrySample = callback => scopeSubscribe(sample => callback({...sample,
          devices: [...(window.__azeronConnected ? [{...sample.devices[0],type:25,handle:3,
            controllerId:'type-25-device-0000000000000003',persistentIdentity:true,supportedButtons:0xf03ffffff,
            status:{...sample.devices[0].status,buttons:4096,leftStick:{x:0.9,y:0},rightStick:{x:0,y:0}}}] : []),
            ...(window.__standardConnected ? [{...sample.devices[0],type:8,handle:8,controllerId:'type-8-device-0000000000000008',
              status:{...sample.devices[0].status,buttons:0,leftStick:{x:0,y:0},rightStick:{x:0,y:0}}}] : []),
            ...(window.__steamConnected ? [{...sample.devices[0],type:24,handle:24,controllerId:'type-24-device-000000000020c0e2'}] : [])]
        }));
      ` })
    })
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1428/?mock')
    await page.getByRole('button', { name: 'Keep them', exact: true }).click({ timeout: 3000 }).catch(() => {})
    await page.locator('.app-shell').waitFor()
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('jsm:navigate-page', { detail: 'overview' })))
    const layoutActions = page.locator('.page-header__actions')
    await layoutActions.getByRole('combobox', { name: 'Controller to configure' }).waitFor()
    const first = page.locator('[data-overview-slot="JOY1"]')
    assert.equal(await page.locator('[data-overview-slot^="JOY"]').count(), 0, 'Shared must not expose Cyborg physical buttons')
    await page.locator('[data-controller-model="xbox-series"]').waitFor()
    assert.equal(await page.getByRole('img', {name:/Azeron Cyborg front/}).count(), 0)
    const sharedSample = await page.evaluate(async () => {
      const {selectedControllerSample} = await import('/src/utils/controllerSelection.ts')
      return selectedControllerSample({omega:99,devices:[{type:25,handle:3,status:{motion:{omega:99},buttons:4096}}]},'')
    })
    assert.deepEqual(sharedSample.devices, [], 'Azeron telemetry cannot highlight standard Shared controls')
    assert.equal(sharedSample.omega, undefined)
    const selector = page.getByRole('combobox', { name: 'Controller to configure' })
    assert.match(await selector.innerText(), /Shared layout/)
    const face = page.locator('[data-overview-slot="face"]')
    assert.doesNotMatch(await face.innerText(), /—/, 'Face summary must explain partial mappings rather than anonymous dashes')
    if (!process.env.JSM_SCOPE_PROFILE) {
      assert.match(await face.innerText(), /Space/)
      assert.match(await face.innerText(), /A only · 3 not set/)
      assert.match(await face.getAttribute('aria-label'), /B: Not set.*X: Not set.*Y: Not set/)
    } else {
      assert.match(await face.innerText(), /all four/)
      assert.match(await face.getAttribute('aria-label'), /A:.*B:.*X:.*Y:/)
      assert.doesNotMatch(await face.innerText(), /Hold A Button/, 'Explicit StartPress is not a delayed hold')
    }
    for (const theme of ['dark', 'light']) {
      await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme)
      for (const size of [{width:1440,height:1000}, {width:900,height:600}]) {
        await page.setViewportSize(size)
        await layoutActions.scrollIntoViewIfNeeded()
        const geometry = await layoutActions.evaluate(el => {
          const box = el.getBoundingClientRect()
          const button = el.querySelector('button').getBoundingClientRect()
          return {left:box.left,right:box.right,buttonRight:button.right,width:innerWidth,
            overflow:document.documentElement.scrollWidth > innerWidth}
        })
        assert(geometry.left >= 0 && geometry.right <= geometry.width)
        assert(geometry.buttonRight <= geometry.right)
        assert.equal(geometry.overflow, false)
        assert.equal(await layoutActions.getByRole('button', {name:'Identify'}).isVisible(), true)
        assert.equal(await selector.count(), 1)
        await page.screenshot({ path: path.join(output, `layout-selector-${theme}-${size.width}.png`) })
        await page.locator('[data-controller-model="xbox-series"]').scrollIntoViewIfNeeded()
        await page.screenshot({ path: path.join(output, `shared-diagram-${theme}-${size.width}.png`) })
      }
    }
    for (const [command, side] of [['ZL', 'left'], ['ZR', 'right']]) {
      await page.locator(`[data-overview-slot="${command}"]`).focus()
      const focusCard = page.locator(`[data-focus-card="${command}"]`)
      await focusCard.waitFor()
      assert.match(await focusCard.innerText(), new RegExp(`proportionally controls the virtual controller’s ${side} trigger`))
      assert.doesNotMatch(await focusCard.innerText(), /Nothing on it yet/)
    }
    await page.setViewportSize({width:1440,height:1000})
    await page.evaluate(() => document.documentElement.dataset.theme = 'dark')
    await face.focus()
    const faceCard = page.locator('[data-focus-card="face"]')
    await faceCard.waitFor()
    await faceCard.scrollIntoViewIfNeeded()
    const readAssignments = card => card.locator('dl > div').evaluateAll(rows => rows.map(row => ({
      input: row.querySelector('dt').textContent.trim(),
      action: row.querySelector('dd').textContent.trim(),
    })))
    const faceAssignments = await readAssignments(faceCard)
    assert.deepEqual(faceAssignments.map(row => row.input), ['A', 'B', 'X', 'Y'])
    assert.match(faceAssignments[0].action, process.env.JSM_SCOPE_PROFILE ? /A Button/ : /Space/)
    assert.equal(faceAssignments.length, 4, 'Each face input retains its own associated action or Not set value')
    await page.screenshot({ path: path.join(output, 'shared-face-focus-1440.png') })
    if (process.env.JSM_SCOPE_PROFILE) {
      const dpad = page.locator('[data-overview-slot="dpad"]')
      const text = await dpad.innerText()
      for (const direction of ['Up:', 'Down:', 'Left:', 'Right:']) assert(text.includes(direction))
      assert.match(text, /Weapon Wheel menu \(while held\)/)
      assert.doesNotMatch(text, /menu1|\+1|Hold D-Pad Left/)
      for (const theme of ['dark', 'light']) {
        await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme)
        for (const size of [{width:1440,height:1000}, {width:900,height:600}]) {
          await page.setViewportSize(size)
          await dpad.focus()
          const card = page.locator('[data-focus-card="dpad"]')
          await card.waitFor()
          const assignments = await readAssignments(card)
          assert.deepEqual(assignments.map(row => row.input), ['Up', 'Down', 'Left', 'Right'])
          assert.deepEqual(assignments.map(row => row.action), ['D-Pad Up', 'D-Pad Down', 'D-Pad Left + Weapon Wheel menu (while held)', 'D-Pad Right'])
          assert.match(await card.innerText(), /Weapon Wheel/)
          assert.doesNotMatch(await card.innerText(), /menu1|\+1/)
          await card.scrollIntoViewIfNeeded()
          const associationGeometry = await card.locator('dl > div').evaluateAll(rows => rows.map(row => {
            const input = row.querySelector('dt').getBoundingClientRect()
            const action = row.querySelector('dd').getBoundingClientRect()
            return {inputRight:input.right,actionLeft:action.left,actionRight:action.right,rowRight:row.getBoundingClientRect().right}
          }))
          for (const row of associationGeometry) {
            assert(row.inputRight < row.actionLeft, 'Input badge and assigned action occupy distinct columns')
            assert(row.actionRight <= row.rowRight + 1, 'Long assigned actions wrap inside their row')
          }
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
          await page.screenshot({path:path.join(output, `shared-dpad-focus-${theme}-${size.width}.png`)})
          await face.focus()
          await faceCard.waitFor()
          await faceCard.scrollIntoViewIfNeeded()
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
          await page.screenshot({path:path.join(output, `shared-face-focus-${theme}-${size.width}.png`)})
        }
      }
    }
    await selector.press('Enter')
    await page.waitForFunction(() => document.activeElement?.getAttribute('role') === 'option')
    await page.keyboard.press('ArrowDown')
    await page.waitForFunction(() => document.activeElement?.textContent.includes('Azeron'))
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('[data-overview-slot="JOY1"]')?.textContent.includes('Ctrl'))
    assert.match(await selector.innerText(), /Azeron Cyborg 2/)
    assert.equal(await selector.evaluate(el => document.activeElement === el), true)
    assert.equal(await page.evaluate(() => window.__scopeWrites), 0)
    await page.screenshot({ path: path.join(output, 'controller-bindings-browser.png') })
    // A telemetry disconnect must not silently change the destination of an edit.
    await page.evaluate(() => window.__azeronConnected = false)
    await page.waitForTimeout(400)
    assert.match(await first.innerText(), /Ctrl/)
    assert.match(await selector.innerText(), /Azeron Cyborg 2/)
    await selector.click()
    await page.getByRole('option', { name: 'Shared layout', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('#editing-controller')?.textContent.includes('Shared layout'))
    assert.equal(await layoutActions.getByRole('combobox').count(), 1)
    await page.evaluate(() => window.__azeronConnected = true)
    assert.match(await selector.innerText(), /Shared layout/)
    assert.equal(await page.locator('[data-overview-slot^="JOY"]').count(), 0)
    await page.locator('[data-controller-model="xbox-series"]').waitFor()
    await page.evaluate(() => window.__standardConnected = true)
    await page.waitForTimeout(400)
    assert.equal(await page.locator('[data-overview-slot^="JOY"]').count(), 0, 'Mixed-device order cannot switch Shared to the Azeron')
    await page.evaluate(() => window.__azeronConnected = false)
    await page.locator('[data-controller-model="xbox-series"]').waitFor()
    assert.match(await selector.innerText(), /Shared layout/, 'Standard-only reconnect keeps Shared scope')
    // Switching to Steam and back keeps the same visible control in place.
    await page.evaluate(() => window.__steamConnected = true)
    await selector.click()
    await page.getByRole('option', { name: /Steam Controller/ }).click()
    if (!process.env.JSM_SCOPE_PROFILE) {
      const pad = page.locator('[data-overview-slot="right-pad"]')
      for (const [width, height] of [[1440, 1000], [900, 600]]) {
        await page.setViewportSize({ width, height })
        assert.match(await pad.getAttribute('aria-label'), /Right trackpad: Touch.*Gyro/i)
        await pad.hover()
        const card = page.locator('[data-focus-card="right-pad"]')
        await card.waitFor()
        assert.match(await card.innerText(), /Touch:.*Gyro/i)
        assert.doesNotMatch(await card.innerText(), /Nothing on it yet|Click:/)
        await page.screenshot({path: path.join(output, `right-pad-touch-${width}.png`)})
      }
      await page.setViewportSize({ width: 1440, height: 1000 })
    }
    assert.match(await layoutActions.getByRole('combobox').innerText(), /Steam Controller/)
    await selector.press('Enter')
    await page.getByRole('listbox').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('listbox').waitFor({state:'detached'})
    await page.waitForFunction(() => document.activeElement === document.getElementById('editing-controller'))
    const largeHeight = (await selector.boundingBox()).height
    await page.getByRole('button', { name: 'Buttons', exact: true }).click()
    await page.locator('.titlebar #editing-controller').waitFor()
    assert.equal(await selector.count(), 1)
    assert((await selector.boundingBox()).height < largeHeight)
    assert.match(await selector.innerText(), /Steam Controller/)
    await selector.click()
    await page.getByRole('option', { name: /Azeron/ }).first().click()
    await page.getByRole('button', { name: 'Layout', exact: true }).click()
    assert.match(await layoutActions.getByRole('combobox').innerText(), /Azeron/)
    assert.equal(await selector.count(), 1)
    assert.equal(await page.evaluate(() => window.__scopeWrites), 0)
    assert.deepEqual(errors, [])
    console.log('PASS: Shared uses standard diagram/controls without Azeron telemetry; explicit Azeron selection reveals physical bindings without writes; mixed/offline/reconnected device scopes preserved; dark/light desktop/minimum layouts fit')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
