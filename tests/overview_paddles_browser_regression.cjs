const assert = require('node:assert/strict')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')
const fs = require('node:fs')
const fixture = ['RESET_MAPPINGS', 'VIRTUAL_CONTROLLER = XBOX', 'LSL = X_B', 'LSR = X_A', 'RSR = X_RT', 'RSL = X_Y'].join('\n')
;(async () => {
  const browser = await chromium.launch({ channel:'msedge', headless:true })
  try {
    fs.mkdirSync('tmp',{recursive:true})
    const page = await browser.newPage()
    page.setDefaultTimeout(6000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.goto((process.env.JSM_TEST_URL || 'http://127.0.0.1:1420') + '/?mock')
    await page.waitForFunction(() => window.__pad && document.querySelector('.titlebar') && window.electronAPI?.saveLibraryProfile)
    await page.waitForTimeout(650)
    await page.evaluate(text => window.electronAPI.saveLibraryProfile('Paddles',text), fixture)
    await page.evaluate(() => window.dispatchEvent(new Event('jsm:library-changed')))
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('jsm:navigate-page', {detail:'configurations'})))
    await page.locator('[data-profile="Paddles"] > button').first().focus()
    await page.keyboard.press('Enter')
    const row = key => page.locator('[data-overview-slot="'+key+'"]')
    const pad = async key => {
      await page.evaluate(k => window.__pad.press([k],90),key)
      await page.waitForTimeout(330)
    }
    const focused = key => row(key).evaluate(el => el === document.activeElement)
    await row('LSL').waitFor()
    for (const [width,height] of [[1440,900],[1280,720],[900,600]]) {
      await page.setViewportSize({width,height})
      await row('LSL').focus()
      await page.waitForTimeout(420)
      await page.screenshot({path:'tmp/paddles-'+width+'.png'})
      const keys = side => page.locator('[data-overview-group="'+side+'"] [data-overview-slot]').evaluateAll(nodes=>nodes.map(el=>el.dataset.overviewSlot))
      const left = await keys('left'), right = await keys('right')
      for (const [a,b] of [['LSL','RSR'],['LSR','RSL'],['MISC6','MISC5']]) {
        assert.equal((await row(a).boundingBox()).y, (await row(b).boundingBox()).y, a+' and '+b+' align at '+width)
      }
      for (const [list,upper,lower] of [[left,'LSL','LSR'],[right,'RSR','RSL']]) {
        assert.equal(list.indexOf(lower),list.indexOf(upper)+1)
        const top = await row(upper).boundingBox(), bottom = await row(lower).boundingBox()
        assert.equal(top.x,bottom.x)
        assert(bottom.y >= top.y+top.height-1 && bottom.y < top.y+top.height+12)
        await row(upper).focus()
        await pad('DOWN')
        assert(await focused(lower), 'Down to '+lower)
        await pad('S')
        await page.locator('[data-binding-sheet]').waitFor()
        await pad('E')
        assert(await focused(lower), 'Back to '+lower)
        await pad('UP')
        assert(await focused(upper), 'Up to '+upper)
      }
    }
    assert.deepEqual(errors,[])
    console.log('PASS: paddle pairs, controller navigation and focus return at all three sizes')
  } finally { await browser.close() }
})().catch(error=>{console.error(error);process.exitCode=1})
