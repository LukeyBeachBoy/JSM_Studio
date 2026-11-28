const assert = require('node:assert/strict')
const fs = require('node:fs')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.addInitScript(() => {
      const profiles = Object.fromEntries(['The Finals', 'Sniper', 'Menus', 'Wardogs', 'Layered', 'Gamepad', 'Windows Sign-in', 'Desktop', 'Quick Access Chord'].map(name => [name, 'RESET_MAPPINGS\n']))
      for (const name of ['Sniper', 'Menus', 'Wardogs', 'Layered']) {
        const finals = ['Sniper', 'Menus'].includes(name)
        profiles[name] += '# @game ' + JSON.stringify({steamAppId: finals ? '2073850' : '1867240', name: finals ? 'THE FINALS' : 'WARDOGS'})
      }
      const rules = [{kind:'profile', profileName:'The Finals', processName:'Discovery', exePath:'C:/Games/The Finals/Discovery.exe', paused:true}]
      localStorage.setItem('jsm.profileLastUsed', JSON.stringify({Menus: 5000}))
      window.modified = {Layered: 4000, Gamepad: 3000}
      window.appliedPaths = []
      window.electronAPI = {
        applyProfile: async path => { window.appliedPaths.push(path); return { restarted:false } },
        getActiveProfile: async () => ({name:'Desktop',path:'profiles-library/Desktop.txt',content:profiles.Desktop}),
        listLibraryProfiles: async () => Object.keys(profiles),
        listLibraryProfileMeta: async () => Object.keys(profiles).map(name => ({name, modifiedAtMs: window.modified[name] || 0})),
        listAutoloadRules: async () => rules,
        saveAutoloadRule: async () => { throw new Error('A library-only link replaced the existing launch rule') },
        loadLibraryProfile: async name => ({name, content:profiles[name]}),
        saveLibraryProfile: async (name, content) => { profiles[name] = content; return {name} },
        steamAppForExe: async () => ({appId:'2073850',name:'THE FINALS'}),
      }
      window.testProfiles = profiles
    })
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1420')
    const home = page.getByRole('region', {name:'Your games'})
    const homeCards = home.locator('button[data-art] b')
    const openFinals = home.getByRole('button', {name:'THE FINALS 3 configurations'})
    await openFinals.waitFor()
    assert.deepEqual(await homeCards.allTextContents(), ['THE FINALS', 'WARDOGS', 'Gamepad', 'Quick Access Chord'])
    await page.evaluate(() => { window.modified.Wardogs = 6000; window.dispatchEvent(new Event('jsm:library-changed')) })
    await page.waitForFunction(() => document.querySelector('[aria-labelledby="home-studio-title"] [data-art] b')?.textContent === 'WARDOGS')
    for (const [width, height] of [[1440,900], [900,600]]) {
      await page.setViewportSize({width,height})
      const wardogs = home.getByRole('button', {name:'WARDOGS 2 configurations'})
      await wardogs.press('Tab')
      assert.ok(await openFinals.evaluate(el => el === document.activeElement), 'Tab goes straight to the next game')
      await openFinals.press('Shift+Tab')
      assert.ok(await wardogs.evaluate(el => el === document.activeElement), 'Shift+Tab goes straight back')
      await wardogs.press(width === 900 ? 'ArrowDown' : 'ArrowRight')
      assert.ok(await openFinals.evaluate(el => el === document.activeElement), 'one directional press moves one game')
      assert.ok(await home.evaluate(el => el.scrollWidth <= el.clientWidth))
      fs.mkdirSync('tests/tmp', {recursive:true})
      await page.screenshot({path:`tests/tmp/home-game-groups-${width}.png`, animations:'disabled'})
      await openFinals.press('Enter')
      const picker = page.getByRole('dialog', {name:'THE FINALS'})
      await picker.getByRole('button', {name:'Menus'}).waitFor()
      assert.equal(await picker.locator('button[data-autofocus]').textContent(), 'Menus')
      await page.keyboard.press('Escape')
      await picker.waitFor({state:'hidden'})
    }
    await home.getByRole('button', {name:'Apply Gamepad', exact:true}).click()
    await page.waitForFunction(() => window.appliedPaths.at(-1) === 'profiles-library/Gamepad.txt')
    await openFinals.focus()
    await page.keyboard.press('x')
    const applyPicker = page.getByRole('dialog', {name:'THE FINALS'})
    await applyPicker.getByText('Choose a configuration to apply').waitFor()
    await applyPicker.getByRole('button', {name:'Menus',exact:true}).click()
    await page.waitForFunction(() => window.appliedPaths.at(-1) === 'profiles-library/Menus.txt')
    await openFinals.click()
    await page.getByRole('dialog', {name:'THE FINALS'}).getByRole('button', {name:'Sniper'}).click()
    await page.getByRole('heading', {name:'Sniper', level:1}).waitFor()
    const speed = page.getByRole('slider', {name:'Gyro speed'})
    await speed.press('Enter')
    await speed.press('ArrowRight')
    await speed.press('Escape')
    const applyDesktop = home.getByRole('button', {name:'Apply Desktop', exact:true})
    const dirty = page.getByRole('alertdialog', {name:'Unsaved changes in Sniper'})
    await applyDesktop.click()
    await dirty.getByRole('button', {name:'Cancel',exact:true}).click()
    assert.equal(await page.evaluate(() => window.appliedPaths.at(-1)), 'profiles-library/Menus.txt')
    await applyDesktop.click()
    await dirty.getByRole('button', {name:/Keep draft and switch/}).click()
    await page.waitForFunction(() => window.appliedPaths.at(-1) === 'profiles-library/Desktop.txt')
    await openFinals.waitFor()
    await page.getByRole('button', {name:'Library', exact:true}).click()
    const games = page.getByRole('list', {name:'Your games', exact:true})
    const standalone = page.getByRole('list', {name:'Standalone configurations'})
    const finals = games.getByRole('button', {name:/^THE FINALS · (?:Live · )?3 configurations$/})
    await finals.waitFor()
    assert.equal(await games.getByRole('button').count(), 2)
    await games.getByRole('button', {name:'WARDOGS · 2 configurations'}).waitFor()
    await page.waitForFunction(() => [...document.querySelectorAll('[aria-label="Standalone configurations"] img')].filter(i => i.naturalWidth > 0).length === 4)
    for (const [width, height] of [[1440,900], [900,600]]) {
      await page.setViewportSize({width,height})
      await finals.focus()
      assert.ok(await games.evaluate(el => el.scrollWidth <= el.clientWidth))
      fs.mkdirSync('tests/tmp', {recursive:true})
      await page.screenshot({path:`tests/tmp/game-groups-${width}.png`,animations:'disabled'})
      await finals.press('Enter')
      const picker = page.getByRole('dialog', {name:'THE FINALS'})
      await picker.getByRole('button', {name:/^Sniper/}).click()
      await page.locator('[data-profile-detail="Sniper"]').waitFor()
      await finals.click()
      await page.keyboard.press('Escape')
      await picker.waitFor({state:'hidden'})
    }
    await standalone.getByRole('button', {name:/^Gamepad/}).click()
    await page.locator('[data-profile-detail="Gamepad"]').getByRole('button', {name:/Duplicate, rename/}).click()
    await page.getByRole('button', {name:/^Game group/}).click()
    await page.getByRole('radio', {name:'THE FINALS'}).click()
    await games.getByRole('button', {name:/^THE FINALS · (?:Live · )?4 configurations$/}).waitFor()
    assert.ok((await page.evaluate(() => window.testProfiles.Gamepad)).includes('"steamAppId":"2073850"'))
    assert.equal(await page.evaluate(async () => {
      const { associateNewConfiguration } = await import('/src/hooks/useLibraryGraph.ts')
      return associateNewConfiguration('Discovery', 'Another layout', 'C:/Games/The Finals/Discovery.exe', false)
    }), true)
    assert.deepEqual(errors, [])
    console.log('PASS game groups, member selection, existing-game linking, artwork and both viewport sizes')
  } finally { await browser.close() }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
