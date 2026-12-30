// Hidden WebView2 windows may still report document.visibilityState === 'visible'.
// Exercise the real Home component with a synthetic clock and focus events, no mapper.
const assert = require('node:assert/strict')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
    await page.addInitScript(() => {
      const profile = { name: 'Test', path: 'profiles-library/Test.txt', content: 'RESET_MAPPINGS\nN = ENTER\n' }
      window.electronAPI = {
        getActiveProfile: async () => profile,
        listLibraryProfiles: async () => [profile.name],
        loadLibraryProfile: async () => profile,
      }
      window.telemetry = { onSample: callback => {
        callback({ console: 'ready', activeProfile: profile.path, devices: [] })
        return () => {}
      }}
      let focused = false, hidden = false
      Object.defineProperty(document, 'hasFocus', { value: () => focused })
      Object.defineProperty(document, 'hidden', { get: () => hidden })
      window.editorActive = (focus, hide) => {
        focused = focus
        hidden = hide
        window.dispatchEvent(new Event(focus ? 'focus' : 'blur'))
        document.dispatchEvent(new Event('visibilitychange'))
      }
    })
    await page.clock.install({ time: new Date('2026-12-29T20:10:01Z') })
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1420')
    const time = page.locator('.titlebar__clock')
    await time.waitFor({ state: 'attached', timeout: 15000 })
    await page.clock.pauseAt(new Date('2026-12-29T20:10:20Z'))
    const current = () => time.getAttribute('datetime')
    const now = () => page.evaluate(() => new Date().toISOString())
    const activate = (focus, hide) => page.evaluate(([focus, hide]) => window.editorActive(focus, hide), [focus, hide])
    const expectCurrent = async () => {
      const expected = await now()
      await page.waitForFunction(t => document.querySelector('.titlebar__clock')?.dateTime === t, expected, { polling: 20, timeout: 3000 })
    }
    const expectStill = async description => {
      const initial = await current()
      await page.clock.fastForward(125000)
      // Flush the React commit while the virtual clock remains paused.
      await page.evaluate(() => new Promise(resolve => {
        const ch = new MessageChannel()
        ch.port1.onmessage = () => { ch.port1.close(); ch.port2.close(); resolve() }
        ch.port2.postMessage(null)
      }))
      assert.equal(await current(), initial, description)
    }
    await expectStill('tray startup must not repaint Home')
    await activate(true, false)
    await expectCurrent()
    const first = await time.innerText()
    await page.clock.fastForward(35000)
    await expectCurrent()
    assert.notEqual(await time.innerText(), first, 'foreground clock must advance on the minute')
    await activate(false, false)
    await expectStill('a game has focus')
    await activate(true, true)
    await expectStill('a hidden editor remains idle even if focused')
    await activate(true, false)
    await expectCurrent()
    await activate(false, true)
    await expectStill('a second hide must cancel the new timer too')
    await activate(true, false)
    await expectCurrent()
    assert.deepEqual(errors, [])
    console.log('Editor clocks pause in tray, on blur and while hidden, then catch up on foreground.')
  } finally { await browser.close() }
}
run().catch(e => { console.error(e); process.exitCode = 1 })
