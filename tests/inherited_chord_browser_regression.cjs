const assert = require('node:assert/strict')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
require('node:fs').mkdirSync('tmp',{recursive:true})
const device = 'type-24-device-0000000000000001'
const fixture = [
  'RESET_MAPPINGS', 'VIRTUAL_CONTROLLER = XBOX',
  '# @controller type-24 RSR = X_B',
  '# @controller type-24 TOUCH,RSR = X_RT',
  '# @controller ' + device + ' RSR = X_RT',
  '# @controller ' + device + ' TOUCH,RSR = NONE',
  '# @controller ' + device + ' RSL = X_Y',
].join('\n') + '\n'
;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    for (const [width, height] of [[1440,900],[900,600]]) {
      const page = await browser.newPage({ viewport: { width, height } })
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      page.setDefaultTimeout(5000)
      await page.addInitScript(id => localStorage.setItem('jsm.editingController', id), device)
      await page.goto((process.env.JSM_TEST_URL || 'http://127.0.0.1:1420') + '/?mock')
      await page.waitForFunction(() => window.__pad && document.querySelector('.titlebar') && window.electronAPI?.saveLibraryProfile)
      await page.waitForTimeout(650)
      await page.evaluate(text => window.electronAPI.saveLibraryProfile('Chords', text), fixture)
      await page.evaluate(() => window.dispatchEvent(new Event('jsm:library-changed')))
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('jsm:navigate-page', { detail: 'configurations' })))
      await page.locator('[data-profile="Chords"] > button').first().focus()
      await page.keyboard.press('Enter')
      await page.locator('[data-overview-slot]').first().waitFor()
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('jsm:navigate-page', { detail: 'buttons' })))
      const pad = async key => {
        await page.evaluate(k => window.__pad.press([k], 90), key)
        await page.waitForTimeout(340)
      }
      const r4 = page.locator('details[data-input-command="RSR"]')
      const row = page.locator('[data-modeshift-row="TOUCH"]')
      await r4.locator('summary').first().click()
      const chords = r4.locator('[data-fold="while-holding"]')
      await page.waitForTimeout(330)
      await chords.focus()
      await pad('S')
      await row.waitFor()
      await page.waitForTimeout(330)
      assert.match(await row.innerText(), /nothing/i)
      await page.screenshot({path:'tmp/r4-before-'+width+'.png'})
      await pad('N')
      await page.getByText('Remove chord', {exact:true}).first().waitFor()
      await pad('DOWN')
      await pad('S')
      await page.screenshot({path:'tmp/r4-after-'+width+'.png'})
      assert.equal(await row.count(), 0)
      assert.match(await chords.innerText(), /None/)
      assert.match(await r4.innerText(), /Right Trigger/)
      assert(await chords.evaluate(el => el === document.activeElement))
      await pad('S')
      await page.locator('[data-step="1"]').waitFor()
      assert.equal(await row.count(), 0)
      await pad('E')
      assert(await chords.evaluate(el => el === document.activeElement))
      await pad('E')
      await page.keyboard.press('m')
      await page.getByRole('button', { name: /^Review changes/ }).click()
      const review = page.locator('[data-subpage][aria-label$="Review changes"]')
      await review.getByText('Use normal binding', {exact:true}).first().waitFor()
      await page.waitForTimeout(340)
      await page.screenshot({path:'tmp/r4-review-'+width+'.png'})
      await pad('E')
      await page.keyboard.press('Control+s')
      await page.waitForTimeout(450)
      const saved = await page.evaluate(async () => (await window.electronAPI.loadLibraryProfile('Chords')).content)
      assert(saved.includes('# @controller ' + device + ' TOUCH,RSR = NO_CHORD'))
      assert(saved.includes('# @controller ' + device + ' RSR = X_RT'))
      assert(saved.includes('# @controller ' + device + ' RSL = X_Y'))
      assert.deepEqual(errors, [])
      await page.close()
    }
    console.log('PASS: removing inherited R4 chord with controller')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
