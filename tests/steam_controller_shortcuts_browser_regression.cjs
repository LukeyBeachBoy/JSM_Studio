// Renderer-only interaction and focus tests. No controller or runtime is started.
const assert = require('node:assert/strict')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(profile => {
      let content = sessionStorage.saved || profile
      window.electronAPI = {
        getActiveProfile: async () => ({ name: 'Parity', path: 'profiles-library/Parity.txt', content }),
        listLibraryProfiles: async () => ['Parity'], loadLibraryProfile: async () => ({ name: 'Parity', content }),
        readConfigFile: async () => '', getRuntimeMappingState: async () => ({ mappingEnabled: true, firmwareSoundPromptDone: true }),
        saveLibraryProfile: async (name, next) => { sessionStorage.saved = content = next; window.__paritySaved = next; return { name } },
        applyProfile: async path => ({ path, mappingEnabled: true }),
      }
      window.telemetry = { onSample: callback => {
        const emit = () => callback({ omega: 12, activeProfile: 'profiles-library/Parity.txt', devices: [{ handle: 1, controllerId: 'type-24-device-0123456789abcdef', type: 24, supportedButtons: 8589934591,
          status: { buttons: 0, leftStick: { x: 0, y: 0 }, rightStick: { x: 0, y: 0 }, triggers: { left: 0, right: 0 }, gyro: { x: 0, y: 0, z: 0 },
            virtualSticks: { left: { x: 0.1, y: 0 }, right: { x: 0.3, y: -0.2 } } } }] })
        emit(); const timer = setInterval(emit, 100); return () => clearInterval(timer)
      } }
    }, [
      'RESET_MAPPINGS', 'VIRTUAL_CONTROLLER = XBOX', 'GYRO_OUTPUT = MOUSE',
      '# @overlay RIGHT:MISC2 at 0.8 0.75 size 280 show never',
      ...['RIGHT_TOUCHPAD_MODE = MOUSE', 'MISC2,RIGHT_TOUCHPAD_MODE = GRID_AND_STICK',
        'MISC2,RIGHT_GRID_SIZE = 2 2', 'MISC2,RIGHT_GRID_SHAPE = FOUR_WAY',
        'MISC2,RIGHT_GRID_REQUIRES_CLICK = ON', 'MISC2,RIGHT_TOUCH_STICK_MODE = NO_MOUSE',
        'MISC2,RT1 = X_UP', 'MISC2,RT2 = X_RIGHT', 'MISC2,RT3 = X_DOWN', 'MISC2,RT4 = X_LEFT',
        '# @label MISC2,RT1 = Focus'].map(line => '# @controller type-24-device-0123456789abcdef ' + line),
    ].join('\n') + '\n')
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1421')
    // Verify the index and Review share editor ownership, including released
    // shifts, inherited rows, aliases, and settings that don't identify a side.
    const index = await page.evaluate(async () => {
      const { shiftDirectory } = await import('/src/utils/shiftDirectory.ts')
      const { reviewDestination } = await import('/src/utils/reviewDestination.ts')
      const text = ['MISC2,RIGHT_TOUCHPAD_MODE = GRID_AND_STICK', 'MISC2,RT1 = X_UP',
        '!L3,RM1 = X_DOWN', 'S,ZL_MODE = NO_SKIP', 'N,GYRO_SENS = 2',
        'W,STICK_SENS = 2', 'SL,LEFT_STICK_MODE = MOUSE', 'R3,R3 = B'].join('\n')
      const rows = shiftDirectory([{ layerId: '', layerName: 'Default', text },
        { layerId: 'drive', layerName: 'Driving', text: text + '\nE,LEFT_STICK_MODE = MOUSE' }])
      return rows.map(({ layerId, input, trigger, changes }) => {
        const { target } = reviewDestination({ kind: 'entry', key: trigger + ',' + changes[0][0], after: changes[0][1] })
        return [layerId, input, trigger, target.page ?? target.kind]
      })
    })
    assert.deepEqual(index, [['', 'GYRO', 'N', 'gyro'], ['drive', 'LEFT_STICK', 'E', 'joysticks'],
      ['', 'RIGHT_PAD', 'MISC2', 'touchpad'], ['', 'RIGHT_STICK', '!L3', 'joysticks'], ['', 'ZL', 'S', 'triggers']])
    const keys = async (...steps) => {
      for (const step of steps) {
        if (step.startsWith('@')) await page.evaluate(button =>
          window.dispatchEvent(new CustomEvent('jsm:pad-press', { detail: { button } })), step.slice(1))
        else await page.keyboard.press(step)
        // Wait for sheet entry and the focus hand-off before sending the next shortcut.
        await page.waitForTimeout(['Enter', 'Escape', 'y', '@A', '@Y'].includes(step) ? 370 : 155)
      }
    }
    const focused = async expected => {
      const current = await page.evaluate(() => {
        const el = document.activeElement
        return el.getAttribute('aria-label') || el.innerText || el.value || ''
      })
      assert.match(current, expected)
    }
    const down = 'ArrowDown'
    const enter = 'Enter'
    const back = 'Escape'
    const tab = 'PageDown'
    for (const [width, height] of [[1440, 1000], [900, 600]]) {
      await page.setViewportSize({ width, height })
      await page.locator('[data-home-continue]').waitFor()
      await page.waitForTimeout(350)
      await keys(enter, 'y', down, enter)
      await focused(/Right pad click held[\s\S]*Directional pad/)
      await keys(back)
      await focused(/Mode shifts/)
      await keys(down, enter)
      await focused(/Light bar color/)
      await keys(back)
      await focused(/Left trigger/)
      await keys(down, down, down, down, enter, enter)
      await focused(/Space/)
      await keys(tab, tab)
      await focused(/A Button/)
      await keys(back, back)
      await focused(/Left grip/)
      await keys('y', down, enter, enter)
      await focused(/Held button/)
      console.log('PASS directory, Back, lighting, direct picker and gamepad focus', width, height)
      await keys(back)
      await page.reload()
      await page.locator('[data-home-continue]').waitFor()
      await page.waitForTimeout(350)
      await keys(enter, tab, tab, tab, tab, ']', down, down, down, down)
      await focused(/Right pad click held/)
      await keys('@A')
      for (let i = 0; i < 6 && !await page.locator('summary:focus').count(); i++) await keys(down)
      await focused(/Top zone/)
      await keys('@X', '@Y')
      await focused(/^Rename/)
      await keys('@A', back)
      await focused(/Right zone/)
      await keys('@Y', '@A', 't', 'a', 'g', enter)
      await focused(/Right zone[\s\S]*tag/)
      await keys(down, down)
      await focused(/Hidden in game/)
      await keys('@A')
      assert.ok(await page.locator('[data-subpage]').last().getByText('tag', { exact: true }).count())
      await focused(/Appears/)
      assert.ok(await page.evaluate(() => {
        const box = document.activeElement.getBoundingClientRect()
        return document.activeElement.contains(document.elementFromPoint(box.x + 10, box.y + 10))
      }), 'overlay focus is visible')
      await keys(down, down, down, down, enter, down)
      await focused(/Action names/)
      for (const state of ['false', 'true']) {
        await keys('@A')
        assert.equal(await page.locator(':focus').getAttribute('aria-checked'), state)
      }
      await keys('ArrowUp', enter, 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp')
      await focused(/Appears/)
      await keys(enter, 'ArrowLeft', enter, back)
      await focused(/Shown once/)
      await keys(enter, enter, 'ArrowRight', enter, back)
      await focused(/Hidden in game/)
      await keys(back, 'm', enter)
      await focused(/Right pad zone 2/)
      await keys(enter)
      await focused(/Right zone/)
      await keys('Control+s')
      await page.waitForFunction(() => window.__paritySaved?.includes('MISC2,RT2 = tag'))
      const saved = await page.evaluate(() => window.__paritySaved)
      assert.match(saved, /MISC2,RT1 = Focus/)
      assert.match(saved, /MISC2,RT2 = X_RIGHT/)
      assert.match(saved, /@overlay RIGHT:MISC2 .*show never/)
      assert.deepEqual(errors, [])
      console.log('PASS shifted zone shortcuts, overlay, review and save', width, height)
      await page.evaluate(() => sessionStorage.clear())
      await page.reload()
    }
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exit(1) })
