// The Steam Controller uses zones for Studio navigation while the edited
// Quick Access configuration uses its right pad as a mouse.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const { prepare } = require('./gyro_v2_helpers.cjs');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await prepare(page);
    await page.addInitScript(() => {
      const name = 'Quick Access Chord';
      const path = 'profiles-library/Quick Access Chord.txt';
      const content = ['RESET_MAPPINGS', 'RIGHT_TOUCHPAD_MODE = MOUSE', 'RIGHT_TOUCHPAD_SENS = 0.4',
        'TOUCHPAD_ACCEL_MIN_GAIN = 0.4', 'TOUCHPAD_ACCEL_MAX_GAIN = 4',
        'TOUCHPAD_ACCEL_MIN_SPEED = 150', 'TOUCHPAD_ACCEL_MAX_SPEED = 1100'].join('\n');
      window.electronAPI = {
        getActiveProfile: async () => ({ name, path, content }),
        listLibraryProfiles: async () => [name],
        loadLibraryProfile: async () => ({ name, content }),
      };
      window.telemetry = { onSample: callback => {
        const emit = () => callback({ activeProfile: 'AppNavigation.txt', devices: [{
          handle: 1, type: 24, status: {
            buttons: 0, leftStick: { x: 0, y: 0 }, rightStick: { x: 0, y: 0 },
            triggers: { left: 0, right: 0 }, gyro: { x: 0, y: 0, z: 0 },
            leftPad: { x: 0, y: 0, touched: true, speed: 0 }, leftPadVelocity: { x: 50, y: 0 },
            rightPad: { x: 0, y: 0, touched: !!window.__swipe, speed: 0 },
            rightPadVelocity: window.__swipe ?? { x: 0, y: 0 },
          },
        }] });
        emit();
        const timer = setInterval(emit, 50);
        return () => clearInterval(timer);
      } };
    });
    await page.goto(process.env.JSM_TEST_URL || 'http://127.0.0.1:1420');
    await page.locator('[data-home-continue]').click();
    await page.getByRole('button', { name: 'Trackpads', exact: true }).click();
    await page.locator('.section-item').filter({ hasText: 'Right pad' }).click();
    await page.locator('#trackpad-right [data-trackpad-fine-tune]').click();
    const chart = page.getByRole('img', { name: /^Trackpad acceleration curve/ });
    const marker = chart.locator('circle');
    await page.getByText(/Swipe to preview$/).waitFor();
    const idleX = Number(await marker.getAttribute('cx'));
    const idleY = Number(await marker.getAttribute('cy'));
    // The mapper is in navigation mode. Its mouse output speed stays zero.
    await page.evaluate(() => { window.__swipe = { x: 1500, y: 2000 }; });
    await page.getByRole('img', { name: /Live: 1000 pixels per second/ }).waitFor();
    assert(Number(await marker.getAttribute('cx')) > idleX);
    assert(Number(await marker.getAttribute('cy')) < idleY);
    for (const [width, height] of [[1440, 1000], [900, 600]]) {
      await page.setViewportSize({ width, height });
      await chart.scrollIntoViewIfNeeded();
      const bounds = await chart.boundingBox();
      assert(bounds.width > 100 && bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
      await chart.locator('../../..').screenshot({ path: `tmp/parity-verification/pad-gain-${width}.png` });
    }
    await page.evaluate(() => { window.__swipe = null; });
    await page.getByText(/Swipe to preview$/).waitFor();
    assert.equal(Number(await marker.getAttribute('cx')), idleX);
    await page.keyboard.press('Escape');
    await page.locator('[data-subpage]').waitFor({ state: 'detached' });
    console.log('PASS: right-pad curve follows physical swipes in navigation mode, applies edited sensitivity, and resets on lift at desktop and minimum sizes');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
