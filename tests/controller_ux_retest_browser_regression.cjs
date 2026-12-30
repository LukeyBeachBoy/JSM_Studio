// Renderer-only interaction and focus tests. No controller or runtime is started.
const assert = require('node:assert/strict')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    const errors = []; page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(profile => {
      if (sessionStorage.grouped) profile += '\n# @game {"name":"Practice"}\n'
      let content = profile
      const profiles = window.__profiles = { Parity: profile, Harbor: profile.replace('Open boot','Boot'), Ridge: profile.replace('RSR = X F','RSR = Q') }
      window.__requests = []
      window.__applied = []
      window.__connected = true
      window.electronAPI = {
        getActiveProfile: async () => ({ name: 'Parity', path: 'profiles-library/Parity.txt', content }),
        listLibraryProfiles: async () => Object.keys(profiles), loadLibraryProfile: async name => ({ name, content: profiles[name] }),
        runCalibrationCommand: async command => { window.__requests.push(command); return {success:true} },
        readConfigFile: async () => '', getRuntimeMappingState: async () => ({ mappingEnabled: true, firmwareSoundPromptDone: true }),
        saveLibraryProfile: async (name, next) => { profiles[name] = next; window.__paritySaved = next; return { name } },
        applyProfile: async path => { window.__applied.push(path); return { path, mappingEnabled: true } },
      }
      window.telemetry = { onSample: callback => {
        const emit = () => callback({ omega: 12, activeProfile: 'profiles-library/Parity.txt', devices: !window.__connected ? [] : [{ handle: 1, controllerId: 'type-24-device-0123456789abcdef', type: 24, supportedButtons: 8589934591,
          status: { buttons: 0, leftStick: { x: 0, y: 0 }, rightStick: { x: 0, y: 0 }, triggers: { left: 0, right: 0 }, gyro: { x: 0, y: 0, z: 0 },
            virtualSticks: { left: { x: 0.1, y: 0 }, right: { x: 0.3, y: -0.2 } } } }] })
        emit(); const timer = setInterval(emit, 100); return () => clearInterval(timer)
      } }
    }, [
      'RESET_MAPPINGS', 'VIRTUAL_CONTROLLER = XBOX', 'GYRO_OUTPUT = MOUSE',
      ...['RIGHT_TOUCHPAD_MODE = MOUSE', 'MISC2,RIGHT_TOUCHPAD_MODE = GRID_AND_STICK',
        'MISC2,RIGHT_GRID_SIZE = 2 2', 'MISC2,RIGHT_GRID_SHAPE = FOUR_WAY',
        'MISC2,RIGHT_GRID_REQUIRES_CLICK = ON', 'MISC2,RIGHT_TOUCH_STICK_MODE = NO_MOUSE',
        'MISC2,RT1 = X_UP', 'MISC2,RT2 = X_RIGHT', 'MISC2,RT3 = X_DOWN', 'MISC2,RT4 = X_LEFT',
        '# @label MISC2,RT2 = Radio', 'RSR = X F', '# @label RSR = Interact',
        '# @label RSR::RSR%3AF::0 = Open boot', 'RSL = J',
        '# @layer {"id":"drive","name":"Driving","overrides":{"MISC2,RT1":"H","# @label MISC2,RT2":"Radio station"}}',
      ].map(line => '# @controller type-24-device-0123456789abcdef ' + line),
    ].join('\n') + '\n')
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1421')
    const keys = async (...steps) => {
      for (const step of steps) {
        if (step.startsWith('@')) await page.evaluate(button =>
          window.dispatchEvent(new CustomEvent('jsm:pad-press', { detail: { button } })), step.slice(1))
        else await page.keyboard.press(step)
        if (step === 'm') await page.locator('.config-menu [data-key="review"]').waitFor({ timeout: 3500 })
        await page.waitForTimeout(['Enter','Escape','y','m','Control+s'].includes(step) ? 450 : 210)
      }
    }

    const state = () => page.evaluate(() => {
      const el = document.activeElement, value = el.getAttribute('aria-label')||el.innerText||el.value||el.placeholder
      const sel = Array.from(document.querySelectorAll('.picker-detail,[data-focus-caption],[data-text-field]')).map(el=>el.innerText).join(' | ')
      return ((value||el.tagName).slice(0,120) + ' • ' + sel.slice(0,125)).replace(/\s+/g,' ')
    })
    await page.locator('[data-home-continue]').waitFor({timeout:8000})
    const map = {d:'ArrowDown', u:'ArrowUp',l:'ArrowLeft',r:'ArrowRight',e:'Enter',q:'Escape',n:'PageDown',p:'PageUp',k:'Control+k',s:'Control+s',z:'Control+z',a:'Control+a',b:'Backspace'}

    const go = async (sequence, expected) => {
      for (const token of sequence.split(' ')) {
        if (token.startsWith(':')) await page.keyboard.type(token.slice(1).replaceAll('_',' '), {delay: 32})
        else await keys(map[token] || token)
      }
      if (expected) {
        // Wait for the focused picker and footer to settle, never repeat input.
        for (let i = 0; i < 10 && !expected.test(await state()); i++) await page.waitForTimeout(100)
        assert.match(await state(), expected, sequence + ': ' + await state())
      }
    }
    // Focus changes before the previous picker's caption clears on compact screens.
    const expectCleared = async previous => {
      for (let i = 0; i < 10 && previous.test(await state()); i++) await page.waitForTimeout(100)
      assert.doesNotMatch(await state(), previous)
    }
    const snap = async name => {
      if (process.env.JSM_SHOTS) await page.screenshot({path:process.env.JSM_SHOTS + '/' + name + page.viewportSize().width + '.png'})
    }
    const independent = await page.evaluate(async () => {
      const { reviewChanges, revertConfigChange } = await import('/src/utils/configChanges.ts')
      const from = window.__profiles.Parity
      const after = from.replace('Radio station','Traffic').replace('"MISC2,RT1":"H"', '"MISC2,RT1":"J"')
      const changes = reviewChanges(from, after)
      const first = revertConfigChange(after, from, changes.find(row => row.key === '# @label MISC2,RT2'))
      const second = revertConfigChange(first, from, reviewChanges(from,first)[0])
      return [changes.length, changes.every(c => c.layerName === 'Driving' && c.model?.includes('device-')), first === after.replace('Traffic', 'Radio station'), second === from]
    })
    assert.deepEqual(independent,[2,true,true,true])
    for(const [width,height] of [[1440,960],[900,600]]) {
      await page.setViewportSize({width,height})
      await page.reload()
      await page.locator('[data-home-continue]').waitFor()
      await page.waitForTimeout(600)
      // Compact layouts stack Zones above Columns. Check the focused slider
      // before adjusting it so we never reduce the number of menu items.
      await go('e n n n n n n e d d d d d r e d', width === 900 ? /^Zones/ : /^Columns/)
      if (width === 900) await go('d', /^Columns/)
      await go('e l l l l l q')
      assert.equal(await page.getByRole('slider', { name: 'Columns', exact: true }).getAttribute('aria-valuenow'), '3')
      await go(width === 900 ? 'u u u' : 'u u', /zone 5 of 8/i)
      await go('x r', /Delete zone/)
      await go('l r e', /Keep zone/)
      await go('q q', /zone 5 of 8/i)
      await go('d', /zone 8 of 8/i)
      await go('x r', /^Delete zone/)
      await go('q', /zone 8 of 8/i)
      await page.reload()
      await page.locator('[data-home-continue]').waitFor()
      await page.waitForTimeout(500)
      await go('e d d r e r r', /Hold.*Open boot/)
      await go('y a :Garage e', /Hold.*Garage/)
      await snap('hold')
      await go('d e n n', /Xbox A/)
      await go('n', /Make a menu/)
      await expectCleared(/Xbox A/)
      await go('n n n', /Loads /)
      await go('n', /Command/)
      await expectCleared(/Loads |profiles-library/)
      await go('p', /Loads /)
      await go('q q', /R4/)
      // Let the layout restore focus after closing both the picker and its sheet.
      await page.waitForTimeout(500)
      assert.match(await state(), /^R4/)
      await go('m', /Review changes/)
      await go('e', /R4.*Hold F.*Garage/)
      await snap('review')
      await go('x q y d d d', /Copy R4.*Tap X.*Hold F/)
      await go('e d y d d d d', /Add to R5.*Parity.*R4.*Keeps existing actions/)
      await snap('paste')
      await go('e q', /R5.*J.*X.*F/)
      await go('z', /R5.*J/)
      await go('y d e d e', /Held button/)
      for (let i=0; i<6 && !await page.locator('summary:focus').count(); i++) await go('d')
      if (!/Right zone/.test(await state())) await go('x')
      assert.match(await state(), /Right zone.*Radio station/)
      await go('y e a :Broadcast e q m e', /Right pad zone 2.*Radio station.*Broadcast.*Driving/)
      await snap('layer')
      await go('e', /Right zone.*Broadcast/)
      await go('q', /Right pad zone 2.*Broadcast/)
      await go('x')
      await page.waitForTimeout(400)
      await go('q')
      await page.reload()
      await page.locator('[data-home-continue]').waitFor()
      await page.waitForTimeout(600)
      await go('e')
      await go('y d d e r', /Brightness/)
      await go('q y d d e e r')
      const header = page.getByText(/Preview sent to controller|On-screen preview/).last()
      assert.match(await header.innerText(), /Preview sent/)
      await page.evaluate(()=>{window.__connected=false})
      await page.waitForTimeout(550)
      const before = await page.evaluate(()=>window.__requests.length)
      assert.ok(before>0)
      await go('r')
      assert.match(await header.innerText(),/On-screen preview/)
      assert.equal(await page.evaluate(()=>window.__requests.length), before)
      await snap('offline')
      await go('q q')
      await page.reload()
      await page.locator('[data-home-continue]').waitFor()
      await page.waitForTimeout(600)
      await go('e m', /Review changes.*Nothing unsaved/)
      await go('d e', /Parity copy/)
      await go('q')
      assert.equal(await page.evaluate(()=>Object.keys(window.__profiles).length),3)
      await go('m d e a b :Parity e', /already in use/)
      await snap('duplicate')
      await go('a :Drive e')
      assert.equal(await page.evaluate(()=>Object.keys(window.__profiles).length),4)
      await go('d d r', /R4/)
      await go('k :ridge e')
      await page.waitForTimeout(600)
      assert.match(await state(),/R4.*Q.*•.*Q/)
      await go('q', /Edit Parity/)
      await go('e', /Left trigger/)
      // Never land on Apply. A second confirmation from the safe row backs out.
      await page.reload()
      await page.locator('[data-home-continue]').waitFor()
      await page.waitForTimeout(600)
      await go('k :ridge')
      await page.getByText('Ridge', { exact: true }).last().waitFor()
      await go('e')
      await page.waitForTimeout(500)
      await go('m', /Review changes/)
      await go('d', /Save as copy/)
      await go('d', /Undo/)
      await go('d', /Redo/)
      await go('d', /Make Ridge live/)
      await go('e', /Back/)
      await go('e', /Make Ridge live/)
      await go('q')
      assert.deepEqual(await page.evaluate(() => window.__applied), [])

      await page.reload()
      await page.locator('[data-home-continue]').waitFor()
      await page.waitForTimeout(500)
      await go('e d d r e r r d e Shift+Tab Shift+Tab Shift+Tab Shift+Tab Shift+Tab', /Key combo/)
      await go('e d d e q s')
      const saved = await page.evaluate(() => window.__paritySaved)
      assert.match(saved, /# @controller type-24-device-0123456789abcdef RSR = X' LCONTROL_ F_/)
      await go('e r', /Tap X/)
      await go('r', /Hold Left Ctrl.*Open boot.*F/)
      await go('q n n n n')
      if (!/Mouse Swipe/.test(await state())) await go(']')
      await go('d d d', /Click/)
      await go('e')
      // The focused row also says "Pressing the pad in" while the sheet opens.
      await page.locator('[data-when]:focus').waitFor({ timeout: 5000 })
      assert.match(await state(), /^Press\b/)
      await snap('padOwn')
      await go('d d', /Right pad.*Directional pad/)
      assert.doesNotMatch(await page.locator('body').innerText(), /Rt25.*NONE/i)
      await go('e', /Held button/)
      await go('q', /Click/)
      // Start on the side rail. Brackets must move the ring as well as the content.
      await page.reload()
      await page.locator('[data-home-continue]').waitFor()
      await page.waitForTimeout(500)
      await go('e n n n n l l l l l l', /Left pad/)
      await go(']', /Right pad/)
      await go('[', /Left pad/)
      await go('n e r q m e', /Gyro off while holding|Gyro on while holding/)
      await go('e', /Gyro is on/)
      await page.getByRole('button', { name: 'Back to Review', exact: true }).first().waitFor({ timeout: 3500 })
      await go('q', /Gyro off while holding|Gyro on while holding/)
      // Keep all three test profiles in a single game for the Library route.
      await page.evaluate(() => { sessionStorage.grouped = 'yes' })
      await page.reload()
      await page.locator('[data-home-continue]').waitFor()
      await page.waitForTimeout(500)
      await go('k :swap e', /Add one/)
      await go('q k :daisy e', /On-screen keyboard/)
      await go('q k :cyborg e d e r', /Stick is for/)
      await go('q q k :games e', /New for a game/)
      await go('d d d y', /Game artwork/)
      await go('d d d d d d d e')
      assert.equal(await page.locator('.config-source-window textarea:focus').count(),1)
      await go('Control+End e :S_=_K s')
      assert.equal(await page.locator('.config-source-window textarea:focus').count(),1, 'saving should keep the insertion point in the editor')
      assert.match(await page.evaluate(() => window.__profiles.Parity), /S = K/)
      await go('e :E_=_J')
      // Simulate a competing disk writer. Only keyboard input operates the editor.
      await page.evaluate(() => { window.__profiles.Parity += '\n# external edit\n' })
      await go('s')
      assert.match(await page.locator('body').innerText(),/Nothing was overwritten/)
      const disk = await page.evaluate(() => window.__profiles.Parity)
      assert.match(disk, /# external edit/)
      assert.doesNotMatch(disk, /E = J/)
      await go('q')
      await page.evaluate(() => sessionStorage.removeItem('grouped'))
      assert.deepEqual(errors,[])
      console.log('PASS profile, gesture, picker, layer, light and clipboard', width,height)
    }
  } finally { await browser.close() }
})().catch(err=>{console.error(err);process.exit(1)})
