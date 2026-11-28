// Traverse the editor using only keyboard input and raw controller button samples.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')

async function tabTo(page, target) {
  await target.first().waitFor({ state: 'visible' })
  const seen = new Set()
  for (let i = 0; i < 250; i++) {
    if (await target.evaluateAll(items => items.includes(document.activeElement))) return
    const location = await page.locator(':focus').evaluateAll(items => items.map(el => el.outerHTML.slice(0, 350)).join(''))
    if (seen.has(location)) throw Error('Tab cycled before reaching ' + target + ' after ' + [...seen].slice(-18).map(s => s.slice(0, 115)).join(' -> ') + ' at ' + location)
    seen.add(location)
    await page.keyboard.press('Tab')
  }
  throw Error('Tab did not reach ' + target)
}

async function go(page, name) {
  await page.keyboard.press('Control+k')
  const search = page.getByRole('searchbox', { name: 'Search pages, settings and configurations' })
  await tabTo(page, search)
  await page.keyboard.type(name)
  const result = page.getByRole('dialog').getByRole('button').filter({ has: page.locator('b', { hasText: new RegExp('^' + name + '$') }) })
  await tabTo(page, result)
  await page.keyboard.press('Enter')
  await search.waitFor({ state: 'hidden' })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

async function pad(page, bit) {
  await page.evaluate(bit => { window.__buttons = 2 ** bit }, bit)
  await page.waitForTimeout(75)
  await page.evaluate(() => { window.__buttons = 0 })
  await page.waitForTimeout(75)
}

async function walkFields(page, scope) {
  // Exercise each kind of field present on this surface. Retain the original
  // node so that a legitimate change of section doesn't compare different rows.
  const fields = scope.locator('[data-arrows="horizontal"]:not([data-preview-navigation],[aria-disabled="true"]), [role="switch"]:not([aria-disabled="true"])').filter({ visible: true })
  const kinds = new Set()
  for (const field of await fields.all()) {
    if (!await field.isVisible()) continue
    const kind = await field.getAttribute('role') || 'button'
    if (kinds.has(kind)) continue
    kinds.add(kind)
    await tabTo(page, field)
    const node = await field.elementHandle()
    const read = el => [el.getAttribute('aria-valuenow'), el.getAttribute('aria-checked'), el.querySelector('[data-current="true"]')?.textContent, el.textContent]
    const before = await node.evaluate(read)
    await page.keyboard.press('ArrowRight')
    assert.deepEqual(await node.evaluate(read), before, 'Browsing changed ' + before.join(' '))
    await node.dispose()
  }
}

async function inspectDialog(page, entry) {
  await tabTo(page, entry)
  const before = await page.getByRole('dialog').count()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog').nth(before)
  await dialog.waitFor()
  for (const key of ['Tab', 'ArrowDown', 'ArrowRight', 'Shift+Tab']) {
    await page.keyboard.press(key)
    assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)), 'Focus escaped ' + entry + ' on ' + key)
  }
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  assert.ok(await entry.evaluate(el => el === document.activeElement), 'Closing ' + entry + ' should restore its opener')
}

async function fineTuneGroups(page, entry) {
  await tabTo(page, entry)
  await page.keyboard.press('Enter')
  const sheet = page.locator('[data-subpage]').last()
  const rail = sheet.locator('[data-nav-region="fine-tune-rail"]')
  await rail.waitFor()
  const count = await rail.locator('[data-group]').count()
  const visited = new Set()
  for (let i = 0; i < count; i++) {
    const group = await rail.locator('[aria-current="true"]').getAttribute('data-group')
    assert.ok(!visited.has(group), 'Group shortcut skipped a group in ' + entry)
    visited.add(group)
    const content = sheet.locator('[data-nav-region="fine-tune-content"]')
    await walkFields(page, content)
    const advanced = content.getByRole('button', { name: /^Advanced\b/ }).first()
    if (await advanced.isVisible()) await inspectDialog(page, advanced)
    await page.keyboard.press(']')
    if (count > 1) await page.waitForFunction(previous => document.querySelector('[data-subpage] [data-group][aria-current="true"]')?.getAttribute('data-group') !== previous, group)
  }
  await page.keyboard.press('Escape')
  await rail.waitFor({ state: 'hidden' })
  assert.ok(await entry.evaluate(el => el === document.activeElement), 'Closing Fine-tune should restore its opener')
  return visited.size
}

async function audit(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => {
    const content = 'RESET_MAPPINGS\nN = SPACE\nGYRO_ON = ZL\nGYRO_HAPTIC_INTENSITY = 50\nGYRO_HAPTIC_INTERVAL = 7\n'
    document.hasFocus = () => true
    window.__buttons = 0
    window.electronAPI = {
      getActiveProfile: async () => ({ name: 'Game', path: 'profiles-library/Game.txt', content }),
      listLibraryProfiles: async () => ['Game'], loadLibraryProfile: async () => ({ name: 'Game', content }),
      readConfigFile: async () => '', getRuntimeMappingState: async () => ({ mappingEnabled: true, firmwareSoundPromptDone: true }),
    }
    window.telemetry = { onSample(callback) {
      const emit = () => callback({ console: 'ready', activeProfile: 'AppNavigation.txt', devices: [{ handle: 7, type: 24,
        status: { buttons: window.__buttons, gyro: { x: 0, y: 0, z: 0 }, triggers: { left: 0, right: 0 }, leftStick: { x: 0, y: 0 }, rightStick: { x: 0, y: 0 } },
      }] })
      emit()
      const timer = setInterval(emit, 12)
      return () => clearInterval(timer)
    } }
  })
  await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1420')
  await page.locator('[data-home-continue]').waitFor()
  await go(page, 'Gyro')
  await tabTo(page, page.locator('[data-gyro-fine-tune]'))
  await page.keyboard.press('Enter')
  await page.waitForTimeout(200)
  const railItem = page.locator('[data-nav-region="fine-tune-rail"] [aria-current="true"]')
  await tabTo(page, railItem)
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown')
  assert.equal(await railItem.getAttribute('data-group'), 'rumble')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(180)
  const panel = page.locator('[data-gyro-fine-tune-page]')
  const tap = panel.getByRole('radio', { name: /^Tap/ })
  await tabTo(page, tap)
  await pad(page, 12)
  assert.equal(await tap.getAttribute('aria-checked'), 'true')
  await pad(page, 2)
  assert.equal(await page.locator(':focus').textContent(), 'Pulse', 'Left after selecting Tap should land on Pulse')
  assert.equal(await tap.getAttribute('aria-checked'), 'true')
  const strength = panel.locator('[role="slider"][data-setting="GYRO_HAPTIC_INTENSITY"]')
  const value = await strength.getAttribute('aria-valuenow')
  await tabTo(page, strength)
  await pad(page, 2)
  assert.equal(await strength.getAttribute('aria-valuenow'), value)
  assert.equal(await page.locator(':focus').getAttribute('data-group'), 'rumble')
  await tabTo(page, strength)
  await pad(page, 12)
  await pad(page, 3)
  assert.notEqual(await strength.getAttribute('aria-valuenow'), value)
  const out = path.join(__dirname, '../tmp/parity-verification')
  fs.mkdirSync(out, { recursive: true })
  await page.screenshot({ path: path.join(out, 'browse-focus-' + width + '.png') })
  await pad(page, 13)
  assert.ok(await strength.evaluate(el => el === document.activeElement), 'Back ends adjustment on its field')
  await pad(page, 12)
  await pad(page, 12)
  const numberEntry = page.getByRole('dialog', { name: /^Type:/ })
  await numberEntry.waitFor()
  await pad(page, 13)
  await numberEntry.waitFor({ state: 'hidden' })
  assert.ok(await strength.evaluate(el => el === document.activeElement), 'Number entry restores its field')
  await pad(page, 13)
  await panel.waitFor({ state: 'hidden' })
  const options = page.getByRole('button', { name: 'Options: review changes, undo, save', exact: true })
  await tabTo(page, options)
  await page.keyboard.press('Enter')
  await tabTo(page, page.getByRole('button', { name: /^Review changes/ }))
  await page.keyboard.press('Enter')
  const change = page.locator('[data-change-id*="GYRO_HAPTIC_INTENSITY"]').first()
  await tabTo(page, change)
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-setting') === 'GYRO_HAPTIC_INTENSITY')
  assert.ok(await panel.evaluate(el => el.contains(document.activeElement)))
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'hidden' })
  let groups = 0
  const fineTune = { Sticks: '[data-stick-fine-tune-row]', Triggers: '[data-trigger-fine-tune]', Trackpads: '[data-trackpad-fine-tune]', Gyro: '[data-gyro-fine-tune]' }
  const pages = ['Home', 'Layout', 'Buttons', 'Sticks', 'Triggers', 'Trackpads', 'Gyro', 'Menus', 'Layers', 'Games', 'Bases', 'Auto-switch', 'Controller', 'Hold to swap', 'Configuration slots', 'Press timing', 'Hide the real controller', 'Look & language', 'Startup', 'Assistant', 'Guides & reference', 'Troubleshooting log', 'About & credits']
  for (const name of pages) {
    await go(page, name)
    const main = page.locator('main')
    const controls = main.locator('button:not([disabled],[tabindex="-1"]), [tabindex="0"]').filter({ visible: true })
    if (await controls.count()) await tabTo(page, controls)
    for (const key of ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft']) {
      await page.keyboard.press(key)
      assert.ok(await page.locator(':focus').count(), name + ' lost focus on ' + key)
    }
    await walkFields(page, main)
    if (name === 'Menus') {
      await tabTo(page, main.getByRole('radio', { name: /^Weapon wheel/i }))
      await page.keyboard.press('Enter')
      await main.locator('[data-menu-preview]').waitFor()
      await inspectDialog(page, main.getByRole('button', { name: /New menu/i }).first())
      await tabTo(page, main.getByRole('button', { name: /Position on screen/ }).first())
      await page.keyboard.press('Enter')
      const position = page.getByRole('slider', { name: 'Overlay position' })
      await tabTo(page, position)
      const start = await position.getAttribute('aria-valuetext')
      await pad(page, 3)
      assert.equal(await position.getAttribute('aria-valuetext'), start)
      await tabTo(page, position)
      await pad(page, 12)
      await pad(page, 1)
      assert.notEqual(await position.getAttribute('aria-valuetext'), start)
      await pad(page, 13)
      assert.ok(await position.evaluate(el => el === document.activeElement))
      await pad(page, 13)
      await position.waitFor({ state: 'hidden' })
      await walkFields(page, main)
    }
    if (name === 'Buttons') {
      const opener = main.locator('details[data-input-command="S"] > summary')
      await tabTo(page, opener)
      await page.keyboard.press('Enter')
      const details = main.locator('details[data-input-command="S"][open]')
      await details.waitFor()
      await tabTo(page, details.locator('[data-when="more"]'))
      await page.keyboard.press('Enter')
      await inspectDialog(page, details.locator('[data-more-card="simultaneous"]'))
      await page.keyboard.press('Escape')
      if (await details.isVisible()) await page.keyboard.press('Escape')
      await details.waitFor({ state: 'hidden' })
      assert.ok(await opener.evaluate(el => el === document.activeElement))
    }
    if (fineTune[name]) {
      const entry = main.locator(fineTune[name]).first()
      if (await entry.isVisible()) groups += await fineTuneGroups(page, entry)
    }
  }
  assert.deepEqual(errors, [])
  console.log('Passed Rumble, ' + pages.length + ' main pages and ' + groups + ' fine-tune groups at ' + width + '×' + height)
  await page.close()
}

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try { for (const [w, h] of [[1440, 900], [900, 600]]) await audit(browser, w, h) }
  finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
