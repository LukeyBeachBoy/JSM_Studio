// Renderer-only interaction and focus tests. No controller or runtime is started.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
const { assert, prepare, openGyro, top, openFineTune, openRow, openPart, valueRow, save, valueText, eff, typeValue } = require('./gyro_v2_helpers.cjs')
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    page.setDefaultTimeout(15000)
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await prepare(page)
    // Allow the rail's scheduled initial focus to settle before editing a row.
    const settleGroupFocus = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await page.addInitScript(() => {
      let content = 'RESET_MAPPINGS\nMOTION_STICK_MODE = ROTATE_ONLY\nGYRO_ON = MISC6\nGYRO_OUTPUT = MOUSE\nRIGHT_STICK_UNDEADZONE_INNER = 0.2\nRIGHT_STICK_UNPOWER = 2\nLEFT_STICK_UNDEADZONE_INNER = 0.1\nLEFT_TOUCHPAD_MODE = GRID_AND_STICK\nRIGHT_TOUCHPAD_MODE = MOUSE\nUNKNOWN_PARITY_SETTING = preserve_me\n'
      content += 'ONE_EURO_FILTER\nONE_EURO_MIN_CUTOFF = 6 # base smoothing\nONE_EURO_SPEED_COEFF = 0.3\nL,ONE_EURO_MIN_CUTOFF = 0.5 # ADS smoothing\nL,ONE_EURO_SPEED_COEFF = 0.1 # ADS response\n'
      content += 'MIN_GYRO_SENS = 5 3\nMAX_GYRO_SENS = 21 6\nMIN_GYRO_THRESHOLD = 0\nMAX_GYRO_THRESHOLD = 80\nACCEL_CURVE = QUADRATIC\nGYRO_CUTOFF_RECOVERY = 5\nGYRO_STEADYING_FLOOR = 2 1.5\n'
      content += 'GYRO_HAPTIC_INTENSITY = 0\nL,GYRO_HAPTIC_INTENSITY = 20 # ADS feedback\nL,GYRO_HAPTIC_INTERVAL = 10\n'
      content = sessionStorage.getItem('savedProfile') ?? content
      window.electronAPI = {
        getActiveProfile: async () => ({ name: 'Parity', path: 'profiles-library/Parity.txt', content }),
        listLibraryProfiles: async () => ['Parity'], loadLibraryProfile: async () => ({ name: 'Parity', content }),
        readConfigFile: async () => '', getRuntimeMappingState: async () => ({ mappingEnabled: true, firmwareSoundPromptDone: true }),
        saveLibraryProfile: async (name, next) => { content = next; sessionStorage.setItem('savedProfile', next); window.__paritySaved = next; return { name } },
        applyProfile: async path => ({ path, mappingEnabled: true }),
      }
      window.telemetry = { onSample: callback => {
        window.__testOmega = 12
        const emit = () => callback({ omega: window.__testOmega, activeProfile: 'profiles-library/Parity.txt', devices: [{ handle: 1, type: 24, supportedButtons: 8589934591,
          status: { buttons: 0, leftStick: { x: 0, y: 0 }, rightStick: { x: 0, y: 0 }, triggers: { left: 0, right: 0 }, gyro: { x: 0, y: 0, z: 0 },
            virtualSticks: { left: { x: 0.1, y: 0 }, right: { x: 0.3, y: -0.2 } } } }] })
        emit(); const timer = setInterval(emit, 100); return () => clearInterval(timer)
      } }
    })
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1421')
    await openGyro(page)
    await openFineTune(page, 'speed')
    await settleGroupFocus()
    const sourceRow = top(page).getByRole('slider', { name: 'Starting sensitivity for left/right aim', exact: true })
    const badge = sourceRow.getByRole('button', { name: 'Layout options' })
    const options = page.getByRole('dialog', { name: 'Layout options' })
    await badge.click()
    await options.getByRole('button', { name: /Edit source layout/ }).waitFor()
    for (const [width, height] of [[1440, 1000], [900, 600]]) {
      await page.setViewportSize({ width, height })
      assert.ok(await options.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      await options.screenshot({ path: `tmp/layout-options-${width}.png`, animations: 'disabled' })
    }
    await page.keyboard.press('Escape')
    await sourceRow.focus()
    await sourceRow.press('y')
    await options.waitFor()
    await page.keyboard.press('Escape')
    await sourceRow.focus()
    await sourceRow.evaluate(row => row.dispatchEvent(new CustomEvent('jsm:pad', { bubbles: true, cancelable: true, detail: { button: 'Y' } })))
    await options.getByRole('button', { name: /Move to this controller layout/ }).press('Enter')
    await options.waitFor({ state: 'hidden' })
    assert.equal(await valueText(sourceRow), '2×')
    assert.equal(await valueText(valueRow(top(page), 'Starting sensitivity for up/down aim')), '1.5×')
    assert.equal(await badge.count(), 0)
    await page.keyboard.press('Control+z')
    await badge.waitFor()
    await page.keyboard.press('Control+Shift+z')
    await save(page, /# @controller type-24 GYRO_STEADYING_FLOOR = 2 1.5/)
    assert.doesNotMatch(await page.evaluate(() => window.__paritySaved), /^GYRO_STEADYING_FLOOR\s*=/m)
    await page.setViewportSize({ width: 1440, height: 1000 })
    const acceleration = top(page).getByRole('radiogroup', { name: 'Acceleration preset', exact: true })
    const selected = () => acceleration.locator('button[data-current="true"]').innerText()
    assert.equal(await selected(), 'Custom')
    await acceleration.press('Enter')
    for (const expected of ['Strong', 'Gentle', 'Off']) {
      await acceleration.press('ArrowLeft')
      assert.equal(await selected(), expected)
    }
    await save(page, /@gyro-curve DEFAULT = \[/)
    await page.reload()
    await openGyro(page)
    await openFineTune(page, 'speed')
    await settleGroupFocus()
    assert.equal(await badge.count(), 0)
    assert.equal(await valueText(sourceRow), '2×')
    assert.equal(await selected(), 'Off')
    await acceleration.press('Enter')
    for (const expected of ['Gentle', 'Strong', 'Custom']) {
      await acceleration.press('ArrowRight')
      assert.equal(await selected(), expected)
      assert.ok(await acceleration.evaluate(el => el === document.activeElement))
    }
    for (const [width, height] of [[900, 600], [1440, 900], [2560, 1340]]) {
      await page.setViewportSize({ width, height })
      const content = top(page).locator('[data-nav-region="fine-tune-content"]')
      const caption = content.getByText(/^At 2×, a 10° controller turn/)
      const reading = await caption.evaluate(el => {
        const range = document.createRange()
        range.selectNodeContents(el)
        return { lines: range.getClientRects().length, width: el.getBoundingClientRect().width }
      })
      assert.ok(reading.lines > 1, `Sensitivity explanation should wrap at ${width}px`)
      if (width === 2560) {
        assert.ok(reading.width < 600)
        assert.ok((await content.boundingBox()).width < 800, 'Settings and their values stay together on ultrawide displays')
      }
      await top(page).locator('main').evaluate(el => { el.scrollTop = 0 })
      await top(page).screenshot({ animations: 'disabled', path: `tmp/gyro-reading-width-${width}.png` })
      await acceleration.scrollIntoViewIfNeeded()
      assert.ok(await acceleration.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      await acceleration.screenshot({ path: `tmp/gyro-acceleration-selector-${width}.png` })
    }
    await save(page, /@gyro-curve DEFAULT = active/)
    const restored = await page.evaluate(() => window.__paritySaved)
    for (const [key, value] of Object.entries({ MIN_GYRO_SENS: '5 3', MAX_GYRO_SENS: '21 6', ACCEL_CURVE: 'QUADRATIC', MAX_GYRO_THRESHOLD: '80' })) {
      assert.equal(eff(restored, key), value)
    }
    const row = label => valueRow(top(page), label)
    const floorX = row('Starting sensitivity for left/right aim')
    const floorY = row('Starting sensitivity for up/down aim')
    const cutoff = row('Ignore turns slower than')
    const recovery = top(page).getByRole('slider', { name: 'Full sensitivity returns at', exact: true })
    assert.equal(await valueText(floorX), '2×')
    assert.equal(await valueText(floorY), '1.5×')
    await recovery.getByText(/^At 5 °\/s and above, steadying ends\./).waitFor()

    for (const advanced of [false, true]) {
      if (advanced) {
        await openRow(page, /^Advanced/)
        await top(page).getByRole('tab', { name: /^Steadying/ }).click()
      }
      const steadyingSliders = top(page).getByRole('slider', { name: /^(Ignore turns slower than|Starting sensitivity for|Full sensitivity returns at)/ })
      assert.equal(await steadyingSliders.count(), 4)
      for (const [index, expected] of [cutoff, floorX, floorY, recovery].entries()) {
        assert.equal(await steadyingSliders.nth(index).evaluate((row, target) => row === target, await expected.elementHandle()), true)
      }
      const axis = name => top(page).locator(advanced
        ? (name === 'horizontal' ? '.curve-plot__curve' : '.curve-plot__secondary')
        : `[data-response-axis="${name}"]`)
      const steadying = top(page).getByRole('switch', { name: /^Use steadying/ })
      const activePath = await axis('horizontal').getAttribute('d')
      assert.equal(await steadying.getAttribute('aria-checked'), 'true')
      await steadying.press('Enter')
      assert.equal(await steadying.getAttribute('aria-checked'), 'false')
      assert.equal(await steadyingSliders.count(), 1)
      const savedCutoff = parseFloat(await valueText(cutoff))
      const bypassPath = await axis('horizontal').getAttribute('d')
      await typeValue(cutoff, savedCutoff + 1)
      assert.notEqual(await axis('horizontal').getAttribute('d'), bypassPath)
      await typeValue(cutoff, savedCutoff)
      assert.notEqual(await axis('horizontal').getAttribute('d'), activePath)
      if (!advanced) {
        await save(page, /# @controller type-24 GYRO_STEADYING = OFF/)
        await page.reload()
        await openGyro(page)
        await openFineTune(page, 'speed')
    await settleGroupFocus()
        assert.equal(await steadying.getAttribute('aria-checked'), 'false')
      }
      for (const [width, height] of [[1440, 900], [900, 600]]) {
        await page.setViewportSize({ width, height })
        await steadying.evaluate(el => el.scrollIntoView({ block: 'center' }))
        assert.ok(await steadying.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
        await top(page).screenshot({ animations: 'disabled', path: `tmp/steadying-switch-${advanced ? 'advanced' : 'overview'}-${width}.png` })
      }
      await page.setViewportSize({ width: 1440, height: 1000 })
      await steadying.press('Enter')
      assert.equal(await axis('horizontal').getAttribute('d'), activePath)
      const marker = top(page).locator(advanced ? '.curve-plot__live circle' : 'circle[data-live-speed]')
      const priorX = await marker.getAttribute('cx')
      await page.evaluate(v => { window.__testOmega = v }, advanced ? 21 : 17)
      await page.waitForFunction(({ priorX, advanced }) => {
        const surface = [...document.querySelectorAll('[data-subpage]')].at(-1)
        return surface.querySelector(advanced ? '.curve-plot__live circle' : 'circle[data-live-speed]')?.getAttribute('cx') !== priorX
      }, { priorX, advanced })
      for (const [control, value, target] of [
        [floorX, advanced ? 2.3 : 2.1, 'horizontal'], [floorY, advanced ? 1.7 : 1.6, 'vertical'],
        [cutoff, advanced ? 1.2 : 1, 'horizontal'], [recovery, advanced ? 6.5 : 6, 'horizontal'],
      ]) {
        const before = await axis(target).getAttribute('d')
        await typeValue(control, value)
        assert.notEqual(await axis(target).getAttribute('d'), before, `${target} curve redraws when editing ${await control.getAttribute('aria-label')}`)
      }
      for (const [width, height] of [[1440, 1000], [900, 600]]) {
        await page.setViewportSize({ width, height })
        await floorY.scrollIntoViewIfNeeded()
        await floorY.focus()
        // Scroll the focus row to the middle, as if reached from the preceding settings.
        await floorY.evaluate(node => node.scrollIntoView({ block: 'center' }))
        const graph = await axis('horizontal').evaluate(path => path.ownerSVGElement.getBoundingClientRect().toJSON())
        const frame = await top(page).locator('main').boundingBox()
        assert.ok(graph.y >= frame.y - 1 && graph.y + graph.height <= frame.y + frame.height + 1, `entire curve visible while editing at ${width} in ${advanced ? 'advanced' : 'overview'}: ${JSON.stringify({graph,frame})}`)
        assert.ok(await top(page).locator('main').evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'no horizontal overflow')
        for (const theme of ['light', 'dark']) {
          await page.evaluate(theme => { document.documentElement.dataset.theme = theme }, theme)
          await top(page).screenshot({ animations: 'disabled', path: `tmp/gyro-steadying-${advanced ? 'advanced' : 'overview'}-${width}-${theme}.png` })
        }
      }
      await page.setViewportSize({ width: 1440, height: 1000 })
    }
    await save(page, /GYRO_STEADYING_FLOOR = 2.3 1.7/)
    await typeValue(recovery, 0)
    assert.equal(await floorX.getAttribute('aria-disabled'), null)
    await recovery.getByText('Set above 1.2 °/s to ease from your starting sensitivities into full sensitivity.').waitFor()
    await typeValue(floorX, 2.4)
    await typeValue(recovery, 6.5)
    await save(page, /GYRO_STEADYING_FLOOR = 2.4 1.7/)
    await page.keyboard.press('Escape')
    await top(page).locator('button[data-group="steadiness"]').click()
    assert.equal(await floorX.count(), 0)
    await openRow(page, 'Advanced')
    assert.equal(await top(page).getByText('Deadzone & steadying', { exact: true }).count(), 0)
    await openPart(page, 'Angle snapping & braking')
    for (const label of ['Snap to an axis within', 'Braking strength', 'Click damping']) await row(label).waitFor()
    for (let n = 0; n < 2; n++) await page.keyboard.press('Escape')
    await page.locator('[data-gyro-front] section').first().locator('button').last().click()
    await page.locator('[data-while-holding="gyro"]').click()
    await top(page).locator('[data-held="L"]').click()
    await top(page).locator('button[data-group="speed"]').click()
    await typeValue(floorX, 1)
    await typeValue(cutoff, 0.5)
    await save(page, /L,GYRO_CUTOFF_SPEED = 0.5/)
    const saved = await page.evaluate(() => window.__paritySaved)
    assert.equal(eff(saved, 'L,GYRO_STEADYING_FLOOR'), '1 1.7')
    assert.equal(eff(saved, 'GYRO_STEADYING_FLOOR'), '2.4 1.7')
    assert.equal(eff(saved, 'GYRO_CUTOFF_SPEED'), '1.2')
    assert.equal(eff(saved, 'GYRO_CUTOFF_RECOVERY'), '6.5')
    assert.match(saved, /UNKNOWN_PARITY_SETTING = preserve_me/)
    await page.reload()
    await openGyro(page)
    await openFineTune(page, 'speed')
    await settleGroupFocus()
    const toggle = () => top(page).getByRole('switch', { name: /Separate vertical sensitivity/ })
    const startingToggle = () => top(page).getByRole('switch', { name: /Separate vertical starting sensitivity/ })
    const pair = title => top(page).getByRole('group', { name: title, exact: true })
    assert.equal(await pair('Starting sensitivity').getByRole('slider').count(), 2)
    await typeValue(pair('Real-world sensitivity (RWS)').getByRole('slider').nth(1), 4)
    assert.equal(await valueText(pair('Real-world sensitivity (RWS)').getByRole('slider').first()), '5×')
    await openRow(page, /^Advanced/)
    assert.equal(await valueText(pair('Fast-turn sensitivity').getByRole('slider').nth(1)), '8×')
    await toggle().click()
    await page.keyboard.press('Escape')
    assert.equal(await toggle().getAttribute('aria-checked'), 'false')
    assert.equal(await valueText(pair('Starting sensitivity').getByRole('slider').nth(1)), '1.7×')
    await startingToggle().press('Enter')
    assert.equal(await top(page).getByRole('slider', { name: 'Starting sensitivity', exact: true }).count(), 1)
    await toggle().click()
    await openRow(page, /^Advanced/)
    assert.equal(await toggle().getAttribute('aria-checked'), 'true')
    assert.equal(await valueText(pair('Slow-turn sensitivity').getByRole('slider').nth(1)), '5×')
    await top(page).getByRole('tab', { name: /^Steadying/ }).click()
    assert.equal(await startingToggle().getAttribute('aria-checked'), 'false')
    await startingToggle().click()
    assert.equal(await valueText(pair('Starting sensitivity').getByRole('slider').nth(1)), '2.4×')
    await page.keyboard.press('Escape')
    assert.equal(await startingToggle().getAttribute('aria-checked'), 'true')
    await typeValue(pair('Real-world sensitivity (RWS)').getByRole('slider').nth(1), 4)
    await startingToggle().click()
    assert.equal(await valueText(pair('Real-world sensitivity (RWS)').getByRole('slider').nth(1)), '4×')
    await top(page).getByRole('radiogroup', { name: 'Recovery curve' }).getByText('Natural', { exact: true }).click()
    await top(page).getByRole('switch', { name: /Use percentage of base/ }).click()
    const pct = top(page).getByRole('slider', { name: 'Starting percentage', exact: true })
    await typeValue(pct, 45)
    await save(page, /GYRO_STEADYING_PERCENT = 45/)
    await top(page).locator('button[data-group="steadiness"]').click()
    await openRow(page, 'Advanced')
    await top(page).getByRole('switch', { name: /Smooth vertical aim only/ }).click()
    await save(page, /GYRO_SMOOTH_VERTICAL_ONLY = ON/)
    await page.reload()
    await openGyro(page)
    await openFineTune(page, 'speed')
    await settleGroupFocus()
    assert.equal(await valueText(pct), '45%')
    assert.equal(await top(page).getByRole('radiogroup', { name: 'Recovery curve' }).locator('[data-current]').innerText(), 'Natural')
    await top(page).getByRole('switch', { name: /Use percentage of base/ }).click()
    assert.equal(await valueText(top(page).getByRole('slider', { name: 'Starting sensitivity', exact: true })), '2.4×')
    assert.deepEqual(errors, [])
    console.log('PASS: both Sensitivity graphs update for horizontal/vertical floor, cutoff, recovery and motion. Scoped saves, inactive-band editing, Filters relocation and responsive layouts pass.')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
