const fs = require('node:fs')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
const { assert, prepare, openGyro, top, openFineTune, openRow } = require('./gyro_v2_helpers.cjs')

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await prepare(page)
    await page.addInitScript(() => {
      const content = 'RESET_MAPPINGS\nGYRO_ON = NONE\nMIN_GYRO_SENS = 1\nMAX_GYRO_SENS = 3\nMIN_GYRO_THRESHOLD = 0\nMAX_GYRO_THRESHOLD = 80\nACCEL_CURVE = QUADRATIC'
      window.electronAPI = {
        getActiveProfile: async () => ({ name: 'Review', path: 'profiles-library/Review.txt', content }),
        listLibraryProfiles: async () => ['Review'], loadLibraryProfile: async () => ({ name: 'Review', content }),
        readConfigFile: async () => '', getRuntimeMappingState: async () => ({ mappingEnabled: true, firmwareSoundPromptDone: true }),
      }
      window.telemetry = { onSample: callback => {
        window.__testOmega = 12
        const emit = () => callback({ omega: window.__testOmega, activeProfile: 'profiles-library/Review.txt', devices: [{ handle: 1, type: 24, supportedButtons: 8589934591,
          status: { buttons: 0, leftStick: { x: 0, y: 0 }, rightStick: { x: 0, y: 0 }, triggers: { left: 0, right: 0 }, gyro: { x: 0, y: 0, z: 0 },
            virtualSticks: { left: { x: 0.1, y: 0 }, right: { x: 0.3, y: -0.2 } } } }] })
        emit(); const timer = setInterval(emit, 100); return () => clearInterval(timer)
      } }
    })
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1420')
    await openGyro(page)
    await openFineTune(page, 'speed')
    await openRow(page, /^Advanced/)
    const part = top(page)
    for (const key of ['MAX_GYRO_SENS', 'MIN_GYRO_THRESHOLD', 'MAX_GYRO_THRESHOLD']) {
      if (key === 'MIN_GYRO_THRESHOLD') await part.getByRole('tab', { name: /^Acceleration/ }).click()
      const field = part.locator(`[data-setting="${key}"]`).first()
      await field.press('Enter')
      await field.press('ArrowRight')
      await field.press('Escape')
    }
    await part.getByRole('radio', { name: /^Power/ }).click()
    const review = async () => {
      while (await page.locator('[data-subpage]').count()) await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Options: review changes, undo, save', exact: true }).click()
      await page.getByRole('button', { name: /^Review changes/ }).click()
      await page.locator('[data-change-id]').first().waitFor()
    }
    await review()
    const row = key => page.locator(`[data-change-id*="${key}"]`).first()
    assert.match(await row('MIN_GYRO_THRESHOLD').innerText(), /Acceleration starts at/)
    assert.match(await row('MAX_GYRO_SENS').innerText(), /Gyro › Fine-tune › Aim response › Advanced › Sensitivity/)
    fs.mkdirSync('tmp/review-focus', { recursive: true })
    for (const [width, height] of [[1440, 900], [900, 600]]) {
      await page.setViewportSize({ width, height })
      await page.screenshot({ path: `tmp/review-focus/review-${width}.png`, animations: 'disabled' })
      assert.ok(await row('MAX_GYRO_SENS').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    }
    for (const key of ['MAX_GYRO_SENS', 'MIN_GYRO_THRESHOLD', 'MAX_GYRO_THRESHOLD', 'ACCEL_CURVE']) {
      await row(key).press('Enter')
      await page.waitForFunction(key => document.activeElement?.getAttribute('data-setting') === key, key)
      await page.waitForTimeout(250)
      assert.equal(await top(page).locator(':focus').getAttribute('data-setting'), key)
      if (key !== 'ACCEL_CURVE') await review()
    }
    // A hidden curve parameter must remain accessible without changing the chosen shape.
    const exponent = top(page).locator('[data-setting="ACCEL_POWER_EXPONENT"]')
    await exponent.press('Enter')
    await exponent.press('ArrowRight')
    await exponent.press('Escape')
    await top(page).getByRole('radio', { name: /^Natural/ }).click()
    await review()
    await row('ACCEL_POWER_EXPONENT').press('Enter')
    const source = page.locator('.config-source-window textarea')
    await source.waitFor()
    assert.ok(await source.evaluate(el => el === document.activeElement && Number(el.value.slice(el.selectionStart, el.selectionEnd)) > 0))
    assert.match(await source.inputValue(), /ACCEL_CURVE = NATURAL/)
    assert.deepEqual(errors, [])
    console.log('PASS: Review breadcrumbs, compact and desktop layout, keyboard navigation and exact advanced field focus')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exit(1) })
