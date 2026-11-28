const assert = require('node:assert/strict')
const fs = require('node:fs')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/src/platform/desktopBridge.ts*', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: await response.text() + `
        const names = ['finals gyro with sniper binding v3 - Menus', 'Desktop', 'Cyberpunk', 'Uncharted: Legacy of Thieves Collection',
          'Portal', 'Hades', 'Doom', 'Journey', 'Control', 'Windows Sign-in', 'Shared base'];
        const profile = name => ({ name, path: 'profiles-library/' + name + '.txt',
          content: name === 'Shared base' ? 'S = SPACE' : 'RESET_MAPPINGS\\nS = ENTER\\nE = X_B\\nGYRO_ON = ALL ZL MISC5\\n' });
        const slots = { enabled: true, activeSlot: 1, slots: ['Desktop', 'Cyberpunk', 'Uncharted: Legacy of Thieves Collection', null].map(
          (profileName, i) => ({ id: i + 1, name: '', profileName, buttons: [] })) };
        desktopBridge.getActiveProfile = async () => profile('Control');
        window.writes = [];
        desktopBridge.saveLibraryProfile = async name => { window.writes.push(name); return {name}; };
        desktopBridge.applyProfile = async path => { window.writes.push(path); };
        desktopBridge.getSlots = async () => slots;
        desktopBridge.activateSlot = async id => ({ ...slots, activeSlot: id });
        desktopBridge.onAppliedProfileChanged = callback => {
          window.reportApplied = name => callback(profile(name));
          return () => {};
        };
        desktopBridge.listLibraryProfiles = async () => names;
        desktopBridge.deleteLibraryProfile = async name => {
          window.deleted = name;
          names.splice(names.indexOf(name), 1);
          return {success:true, recycled:true};
        };
        desktopBridge.getAutoloadFallback = async () => ({ enabled: true, profileName: 'Doom' });
        desktopBridge.listLibraryProfileMeta = async () => names.map((name, i) => ({
          name, modifiedAtMs: window.lastWrite?.[name] ?? 1000 * i
        }));
        desktopBridge.loadLibraryProfile = async name => {
          if (window.delayRead === name) {
            window.delayRead = null;
            await new Promise(resolve => { window.finishRead = resolve });
          }
          return profile(name);
        };
        desktopBridge.readConfigFile = async path => path.endsWith('slot-2.txt')
          ? 'RESET_MAPPINGS\\nVIRTUAL_CONTROLLER = XBOX\\nS = X_A\\n' : profile('Desktop').content;
        desktopBridge.getRuntimeMappingState = async () => ({mappingEnabled: true, autoloadEnabled: true,
          controllerNavEnabled: true, firmwareSoundPromptDone: true});
        desktopBridge.onTelemetrySample = callback => { callback({activeProfile:'AppNavigation.txt', devices:[]}); return () => {} };
      ` })
    })
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1420')
    const hero = name => page.getByRole('heading', { name, exact: true, level: 1 }).waitFor()
    const slot = id => page.locator(`[data-slots-bar] [data-slot="${id}"]`)
    const shelf = page.getByRole('region', { name: 'Your games' })
    const cards = shelf.locator('[data-art] b')
    const game = name => shelf.getByRole('button', { name: new RegExp('^' + name) })
    const longName = 'Uncharted: Legacy of Thieves Collection'
    await hero('Desktop')
    const gyroTile = page.locator('button[data-caption^="Gyro is on"]')
    assert.match(await gyroTile.innerText(), /While holding LT and misc 5/i)
    assert.deepEqual(await page.evaluate(async () => {
      const { describeGyroOn, summarizeConfiguration } = await import('/src/utils/configSummary.ts')
      return [
        describeGyroOn('GYRO_ON = ALL ZL MISC5', 'steam'),
        describeGyroOn('GYRO_OFF = ANY ZL !MISC5', 'steam'),
        describeGyroOn('GYRO_ON = ANY ZL MISC5', 'playstation'),
        summarizeConfiguration('GYRO_ON = ALL ZL MISC5', 0, 'steam'),
      ]
    }), ['While holding LT and right grip', 'Except while LT is held or right grip is released',
      'While holding L2 or misc 5', 'Shooter · gyro aim while holding LT and right grip'])
    await cards.nth(5).waitFor()
    assert.deepEqual(await cards.allTextContents(), ['Control', 'Journey', 'Doom', 'Hades', 'Portal', longName])
    assert.match(await game('Doom').innerText(), /When no game matches/)
    await slot(2).click()
    await hero('Cyberpunk')
    await page.getByText('Live · saved layout differs', {exact: true}).waitFor()
    await slot(3).click()
    await hero(longName)
    assert.deepEqual((await cards.allTextContents()).slice(0, 2), ['Cyberpunk', 'Desktop'])
    fs.mkdirSync('tests/tmp', { recursive: true })
    for (const [width, height] of [[1440, 900], [900, 600]]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(350)
      assert.ok(await shelf.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      assert.ok(await page.locator('.shell-scroll').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      await page.screenshot({ path: `tests/tmp/home-activity-${width}.png` })
      await gyroTile.scrollIntoViewIfNeeded()
      assert.ok(await gyroTile.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      await page.screenshot({path: `tests/tmp/home-gyro-condition-${width}.png`})
      await shelf.getByRole('button', {name: 'Library', exact: true}).scrollIntoViewIfNeeded()
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await game('Hades').click()
    await hero('Hades')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await hero(longName)
    await page.evaluate(() => { window.delayRead = 'Cyberpunk' })
    await slot(2).click()
    await page.waitForFunction(() => typeof window.finishRead === 'function')
    await slot(1).click()
    await hero('Desktop')
    await page.evaluate(() => window.finishRead())
    await page.waitForTimeout(150)
    await hero('Desktop')
    await page.evaluate(() => { window.lastWrite = { Portal: Date.now() }; window.dispatchEvent(new Event('focus')) })
    await page.waitForFunction(() => document.querySelector('[aria-labelledby="home-studio-title"] [data-art] b')?.textContent === 'Portal')

    await page.locator('[data-home-continue]').click()
    const tabs = page.locator('.page-tabs')
    const active = name => tabs.locator('[aria-current="page"]').filter({ hasText: name }).waitFor()
    await active('Layout')
    await tabs.getByRole('button', {name: 'Buttons', exact: true}).click()
    await tabs.getByRole('button', {name: 'Sticks', exact: true}).click()
    const cdp = await page.context().newCDPSession(page)
    const mouse = async (button, x = 500, y = 200) => {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await cdp.send('Input.dispatchMouseEvent', { type, x, y, button,
          buttons: type === 'mouseReleased' ? 0 : button === 'back' ? 8 : 16, clickCount: 1 })
        if (type === 'mousePressed') await page.waitForTimeout(100)
      }
    }
    await mouse('back')
    await active('Buttons')
    const buttonsEntry = await page.evaluate(() => history.state.page)
    for (const [width, height] of [[1440, 900], [900, 600]]) {
      await page.setViewportSize({ width, height })
      await page.locator('details[data-input-command="E"] > summary').click()
      const binding = page.locator('[data-binding-sheet="E"]')
      await binding.waitFor()
      await page.waitForTimeout(250)
      await page.screenshot({path: `tests/tmp/mouse-back-binding-${width}.png`})
      await binding.getByRole('button', {name: 'Also send', exact:true}).click()
      const picker = page.locator('[data-picker="action-type"]')
      await picker.waitFor()
      // Press over the dimmed area, where a regular pointer press dismisses the picker.
      await mouse('back', 20, 250)
      await picker.waitFor({state:'hidden'})
      assert.ok(await binding.isVisible(), 'one Back from the picker keeps its binding sheet open')
      assert.equal(await page.evaluate(() => document.elementFromPoint(20, 250)?.classList.contains('sheet-layer')), true)
      await mouse('back', 20, 250)
      await binding.waitFor({state:'hidden'})
      await page.waitForTimeout(150)
      assert.equal(await page.evaluate(() => history.state.page), buttonsEntry, 'closing the sidebar keeps the Buttons history entry')
      await page.locator('details[data-input-command="E"] > summary').click()
      await binding.waitFor()
      await mouse('forward', 20, 250)
      assert.ok(await binding.isVisible(), 'Forward leaves a modal open')
      await mouse('back', width - 100, 250)
      await binding.waitFor({state:'hidden'})
    }
    await page.setViewportSize({width:1440,height:900})
    await mouse('back')
    await active('Layout')
    await mouse('forward')
    await active('Buttons')
    await page.evaluate(() => { document.body.dataset.bindingCapture = 'true' })
    await mouse('back')
    await page.evaluate(() => { delete document.body.dataset.bindingCapture })
    await active('Buttons')
    await tabs.getByRole('button', {name: 'Triggers', exact: true}).click()
    await mouse('forward')
    await active('Triggers')
    await page.locator('.home-chip').click()
    await hero('Desktop')
    await page.getByRole('button', {name: 'About slots'}).click()
    await mouse('back')
    await page.getByRole('dialog', {name: 'About slots'}).waitFor({state: 'detached'})
    await hero('Desktop')
    await page.reload()
    await hero('Desktop')
    await cards.nth(5).waitFor()
    assert.equal((await cards.allTextContents())[0], 'Cyberpunk', 'use history survives a restart')
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('jsm:slots', { detail: {enabled:false, activeSlot:1, slots:[]} })))
    await page.evaluate(() => window.reportApplied('Journey'))
    await hero('Journey')
    await page.locator('[data-home-continue]').click()
    await active('Layout')
    await page.evaluate(() => window.reportApplied('Hades'))
    await page.locator('.profile-chip-name').filter({hasText:'Hades'}).waitFor()
    await tabs.getByRole('button', {name:'Buttons', exact:true}).click()
    await page.evaluate(() => window.reportApplied('Doom'))
    assert.equal(await page.locator('.profile-chip-name').innerText(), 'Hades')
    await page.locator('.home-chip').click()
    await hero('Doom')
    const speed = page.getByRole('slider', {name: 'Gyro speed'})
    await speed.press('Enter')
    await speed.press('ArrowRight')
    await speed.press('Escape')
    const draftSpeed = await speed.getAttribute('aria-valuenow')
    await page.evaluate(() => window.reportApplied('Journey'))
    await hero('Journey')
    await page.waitForTimeout(1000)
    assert.deepEqual(await page.evaluate(() => window.writes), [], 'a pending quick tune cannot apply to the next game')
    await game('Doom').click()
    await hero('Doom')
    assert.equal(await speed.getAttribute('aria-valuenow'), draftSpeed, 'the previous game keeps its draft')
    await shelf.getByRole('button', {name:'Library', exact:true}).click()
    const deleteName = 'finals gyro with sniper binding v3 - Menus'
    const profileCard = page.locator(`[data-profile="${deleteName}"] button`)
    for (const [width, height] of [[1440, 900], [900, 600]]) {
      await page.setViewportSize({width, height})
      await profileCard.click()
      const remove = page.locator(`[data-profile-detail="${deleteName}"]`).getByRole('button', {name:'Delete configuration', exact:true})
      await remove.scrollIntoViewIfNeeded()
      await page.screenshot({path:`tests/tmp/library-delete-${width}.png`})
      await remove.click()
      const confirm = page.getByRole('alertdialog', {name:'Delete configuration?'})
      await confirm.waitFor()
      assert.ok((await confirm.innerText()).includes(deleteName))
      const keep = confirm.getByRole('button', {name:'Cancel', exact:true})
      await page.waitForFunction(el => el === document.activeElement, await keep.elementHandle())
      assert.ok(await confirm.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().bottom <= innerHeight))
      await page.screenshot({path:`tests/tmp/library-confirm-${width}.png`, animations:'disabled'})
      const box = await confirm.boundingBox()
      const cancelBox = await keep.boundingBox()
      const deleteBox = await confirm.getByRole('button', {name:'Delete', exact:true}).boundingBox()
      assert.equal(cancelBox.height, deleteBox.height)
      assert.equal(cancelBox.y, deleteBox.y)
      assert.ok(Math.abs(box.x + box.width / 2 - width / 2) < 2)
      if (width === 1440) {
        await page.keyboard.press('Escape')
        await confirm.waitFor({state:'hidden'})
        assert.equal(await page.evaluate(() => window.deleted), undefined)
        await page.locator(`[data-profile-detail="${deleteName}"]`).getByRole('button', {name:/Duplicate, rename/}).click()
        const menu = page.getByRole('dialog', {name:deleteName, exact:true})
        const menuDelete = menu.getByRole('button', {name:'Delete…', exact:true})
        await menuDelete.click()
        await confirm.waitFor()
        await keep.click()
        await page.waitForFunction(el => el === document.activeElement, await menuDelete.elementHandle())
        await page.keyboard.press('Escape')
        await menu.waitFor({state:'hidden'})
      } else {
        await page.evaluate(() => { document.documentElement.dataset.theme = 'light' })
        await page.screenshot({path:'tests/tmp/library-confirm-light.png', animations:'disabled'})
        await confirm.getByRole('button', {name:'Delete', exact:true}).click()
        await profileCard.waitFor({state:'detached'})
        assert.equal(await page.evaluate(() => window.deleted), deleteName)
      }
    }
    assert.deepEqual(errors, [])
    console.log('PASS: six activity-ranked games, slot snapshots, rapid switching, persistent usage, normal/minimum layout, and mouse history')
  } finally { await browser.close() }
}

run().catch(error => { console.error(error); process.exitCode = 1 })
