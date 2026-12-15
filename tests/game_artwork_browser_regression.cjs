const assert = require('node:assert/strict')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
const fs = require('node:fs')
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.addInitScript(() => {
      const profiles = Object.fromEntries(['Apex','GTA VI','Meadow','Orbit','Orbit 2','Rally','Sky','Zen'].map(name =>
        [name, 'RESET_MAPPINGS\n' + (name.startsWith('Orbit') ? '# @game {"name":"Orbit","steamAppId":"999"}\n' : '')]))
      window.electronAPI = {
        getActiveProfile: async () => ({name:'GTA VI',path:'profiles-library/GTA VI.txt',content:profiles['GTA VI']}),
        listLibraryProfiles: async () => Object.keys(profiles),
        loadLibraryProfile: async name => ({name, content:profiles[name]}),
        saveLibraryProfile: async () => { window.unexpectedWrite = true },
        applyProfile: async () => { window.unexpectedWrite = true },
      }
      window.telemetry = { onSample: callback => {
        const emit = () => callback({ activeProfile:'AppNavigation.txt', devices:[{type:24,handle:1,
          status:{buttons:window.bits || 0,leftStick:{x:0,y:0},rightStick:{x:0,y:0},triggers:{left:0,right:0},gyro:{x:0,y:0,z:0}}}] })
        emit()
        const timer = setInterval(emit,40)
        return () => clearInterval(timer)
      }}
    })
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1437')
    const press = async bit => {
      await page.evaluate(b => {window.bits = 1 << b}, bit)
      await page.waitForTimeout(120)
      await page.evaluate(() => {window.bits = 0})
      await page.waitForTimeout(175)
    }
    const sheet = page.getByRole('dialog',{name:'Game artwork'})
    const upload = sheet.locator('input[type=file]')
    const choose = page.getByRole('button',{name:'Artwork',exact:true})
    const hero = page.locator('[data-art]:has(#home-config-title)')
    const image = process.env.JSM_ART_FIXTURE || 'JSM_GUI/jsm_gui_tauri/src/assets/library/gamepad.webp'
    fs.mkdirSync('tmp',{recursive:true})
    for (const [width,height] of [[1440,900],[1280,720],[900,600]]) {
      await page.setViewportSize({width,height})
      await page.getByRole('button',{name:/Edit layout/}).first().focus()
      await press(0) // Up from Edit layout
      assert(await choose.evaluate(el => el === document.activeElement))
      await press(12) // A, Artwork
      await upload.setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('bad file')})
      await sheet.getByRole('alert').waitFor()
      await upload.setInputFiles(image)
      await sheet.getByText('Vertical position',{exact:true}).first().waitFor()
      for (const [label, direction, steps] of [['Horizontal position','ArrowRight',4], ['Vertical position','ArrowLeft',9]]) {
        const slider = sheet.getByRole('slider').filter({ hasText:label })
        await slider.press('Enter')
        for (let i=0; i<steps; i++) await slider.press(direction)
        await slider.press('Escape')
      }
      await page.waitForTimeout(280)
      await page.screenshot({path:`tmp/art-picker-${width}.png`})
      assert(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      await sheet.getByRole('button',{name:'Use artwork'}).click()
      await sheet.waitFor({state:'detached'})
      assert.equal(await hero.getAttribute('data-art'),'custom')
      await page.reload()
      await page.locator('[data-art=custom]:has(#home-config-title)').waitFor()
      assert.equal(await hero.evaluate(el=>el.style.backgroundPosition), '70% 5%')
      await page.waitForTimeout(300)
      await page.screenshot({path:`tmp/art-home-${width}.png`})
      await page.getByRole('button',{name:'Library',exact:true}).click()
      const card = page.locator('[data-profile="GTA VI"] button[data-art]')
      await card.locator('img').waitFor()
      await page.waitForTimeout(350)
      await card.focus()
      await page.screenshot({path:`tmp/art-library-${width}.png`})
      await press(15) // Y, More
      await page.getByRole('dialog').getByText('Game artwork',{exact:true}).waitFor()
      await press(12) // A, Game artwork
      await sheet.waitFor()
      assert.match(await sheet.innerText(),/GTA VI/)
      await press(13) // Back to original game
      await sheet.waitFor({state:'detached'})
      assert(await card.evaluate(el => el===document.activeElement))
      const grouped = page.locator('[data-game-group="steam:999"] button')
      await grouped.focus()
      await press(15)
      await sheet.waitFor()
      await upload.setInputFiles(image)
      await sheet.getByRole('button',{name:'Use artwork'}).click()
      await grouped.locator('img').waitFor()
      await grouped.focus()
      await press(15)
      await sheet.getByRole('button',{name:'Restore default'}).click()
      await grouped.locator('img').waitFor({state:'detached'})
      await card.locator('img').waitFor()
      await page.locator('.home-chip').click()
      await choose.click()
      await sheet.getByRole('button',{name:'Restore default'}).click()
      assert.equal(await hero.getAttribute('data-art'),'flat')
      assert.equal(await page.evaluate(()=>window.unexpectedWrite),undefined)
    }
    assert.deepEqual(errors,[])
    console.log('PASS: game artwork, file validation, persistence, groups, controller return and reset at 1440, 1280 and 900')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
