const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
const { assert, prepare, openFineTune } = require('./gyro_v2_helpers.cjs')

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await prepare(page)
    await page.addInitScript(() => {
      const content = 'RESET_MAPPINGS\nGYRO_ON = ZL\nGYRO_HAPTIC_INTENSITY = 0\nGYRO_HAPTIC_INTERVAL = 15\nGYRO_HAPTIC_SIDE = 2\n'
      window.__padFeedback = []
      window.__profileWrites = 0
      window.electronAPI = {
        getActiveProfile: async () => ({ name: 'Rumble', path: 'profiles-library/Rumble.txt', content }),
        listLibraryProfiles: async () => ['Rumble'], loadLibraryProfile: async () => ({ name: 'Rumble', content }),
        readConfigFile: async () => '', getRuntimeMappingState: async () => ({ mappingEnabled: true, firmwareSoundPromptDone: true }),
        saveLibraryProfile: async () => { window.__profileWrites++ }, applyProfile: async () => { window.__profileWrites++ },
      }
      const listeners = new Set()
      let time = 1000
      const emit = (callback, x, y, handle, mapped) => callback({ ts: time, devices: [{ handle, type: 24,
        status: { buttons: 0, leftStick: { x: 0, y: 0 }, rightStick: { x: 0, y: 0 }, triggers: { left: 0, right: 0 }, gyro: { x, y, z: 0 },
          ...(mapped && { motion: { timestampMs: time, input: mapped, filtered: mapped, derivative: { x: 0, y: 0 }, omega: Math.hypot(mapped.x, mapped.y) } }) },
      }] })
      window.telemetry = { onSample(callback) { listeners.add(callback); emit(callback, 0, 0, 7); return () => listeners.delete(callback) } }
      window.__turn = (x, y, dt, handle, mapped) => { time += dt; for (const cb of listeners) emit(cb, x, y, handle, mapped) }
    })
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1420')
    await page.locator('.app-shell').waitFor()
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('jsm:navigate-page', { detail: 'gyro' })))
    await openFineTune(page, 'rumble')
    const panel = page.locator('[data-gyro-fine-tune-page]')
    const test = panel.getByRole('button', { name: 'Test as you turn' })
    const stop = panel.getByRole('button', { name: 'Stop movement test' })
    const once = panel.getByRole('button', { name: 'Play one pulse' })
    const played = () => page.evaluate(() => window.__padFeedback.filter(pulse => pulse.handle !== undefined))
    const turn = async (x, y, dt = 100, handle = 7, mapped) => {
      await page.evaluate(args => window.__turn(...args), [x, y, dt, handle, mapped])
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
    }
    assert.ok(await test.isDisabled())
    const preset = panel.locator('[data-setting="GYRO_HAPTIC_INTENSITY"]').first()
    await preset.press('Enter')
    await preset.press('ArrowRight')
    await preset.press('Escape')
    await once.click()
    assert.deepEqual(await played(), [{ effect: 1, intensity: 25, side: 2, rumbleMs: 0, rumble: 0, handle: 7 }])
    const needleAngle = () => panel.locator('svg').filter({ hasText: 'between clicks' }).locator('path').last().evaluate(path => {
      const start = path.getPointAtLength(0), end = path.getPointAtLength(path.getTotalLength())
      return Math.round(Math.atan2(end.x - start.x, start.y - end.y) * 180 / Math.PI)
    })
    await turn(0, 0)
    assert.equal(await needleAngle(), 0)
    await turn(0, 100) // positive raw yaw is a left turn
    assert.equal(await needleAngle(), -10)
    await turn(0, -100)
    assert.equal(await needleAngle(), 0)
    await turn(100, 0)
    assert.equal(await needleAngle(), 10)
    await turn(-100, 0)
    assert.equal(await needleAngle(), 0)
    await turn(0, 0, 100, 7, { x: 200, y: 0 })
    assert.equal(await needleAngle(), 20)
    await turn(0, 0, 100, 7, { x: -400, y: 0 })
    assert.equal(await needleAngle(), -20)
    await turn(0, 0, 100, 7, { x: 0, y: -200 })
    assert.equal(await needleAngle(), 0)
    assert.equal((await played()).length, 1)
    await panel.locator('[data-setting="GYRO_HAPTIC_SIDE"]').first().focus()
    const pressX = () => page.evaluate(() => window.dispatchEvent(new CustomEvent('jsm:pad-press', { detail: { button: 'X' } })))
    await pressX()
    await stop.waitFor()
    await turn(60, 80) // 10 degrees
    assert.equal((await played()).length, 1)
    await turn(-30, -40) // another 5 degrees, reversing direction
    assert.equal((await played()).length, 2)
    await turn(0, 0)
    await turn(150, 0, 1500) // stale input cannot accrue distance
    assert.equal((await played()).length, 2)
    await turn(150, 0)
    assert.equal((await played()).length, 3)
    const out = path.resolve(__dirname, '../tmp/parity-verification')
    fs.mkdirSync(out, { recursive: true })
    for (const [width, height] of [[1440, 900], [900, 600]]) {
      await page.setViewportSize({ width, height })
      await stop.scrollIntoViewIfNeeded()
      await page.screenshot({ path: path.join(out, 'gyro-rumble-test-' + width + '.png') })
      const bounds = await once.boundingBox()
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width)
    }
    await stop.click()
    await turn(200, 0)
    assert.equal((await played()).length, 3)
    await test.click()
    await turn(200, 0, 100, 8)
    await test.waitFor()
    assert.equal((await played()).length, 3)
    await test.click()
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await test.waitFor()
    await test.click()
    await panel.locator('button[data-group="speed"]').click()
    await turn(200, 0, 100, 8)
    await panel.locator('button[data-group="rumble"]').click()
    await test.waitFor()
    assert.equal((await played()).length, 3)
    await panel.getByRole('radio', { name: /^Silent/ }).click()
    assert.ok(await once.isDisabled())
    assert.ok(await test.isDisabled())
    assert.equal(await page.evaluate(() => window.__profileWrites), 0)
    assert.deepEqual(errors, [])
    console.log('PASS: motion intervals, one-shot, selected controller, X shortcut, stops, silent and draft-only testing')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
