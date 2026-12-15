// The Steam Controller uses zones for Studio navigation while the edited
// Quick Access configuration uses its right pad as a mouse.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const { prepare, typeValue, valueRow, save, eff } = require('./gyro_v2_helpers.cjs');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await prepare(page);
    page.setDefaultTimeout(5500);
    await page.addInitScript(() => {
      const name = 'Quick Access Chord';
      const path = 'profiles-library/Quick Access Chord.txt';
      const content = ['RESET_MAPPINGS', 'RIGHT_TOUCHPAD_MODE = MOUSE', 'RIGHT_TOUCHPAD_SENS = 0.4',
        'TOUCHPAD_CLICK_HAPTIC_INTENSITY = 85', 'TOUCHPAD_CLICK_DAMPEN = 1', 'TOUCHPAD_CLICK_DAMPEN_THRESHOLD = 0.05',
        'TOUCHPAD_ACCEL_MIN_GAIN = 0.4', 'TOUCHPAD_ACCEL_MAX_GAIN = 4',
        'TOUCHPAD_ACCEL_MIN_SPEED = 150', 'TOUCHPAD_ACCEL_MAX_SPEED = 1100'].join('\n');
      window.__padFeedback = [];
      window.__actions = [];
      window.electronAPI = {
        saveLibraryProfile: async (name, content) => { window.__actions.push('save'); window.__saved = content; return { name }; },
        applyProfile: async path => { window.__actions.push('apply'); return { path, mappingEnabled: true }; },
        getActiveProfile: async () => ({ name, path, content }),
        listLibraryProfiles: async () => [name],
        loadLibraryProfile: async () => ({ name, content }),
      };
      window.telemetry = { onSample: callback => {
        const emit = () => callback({ activeProfile: 'AppNavigation.txt', devices: [{
          handle: 1, type: 24, activeProfile: 'AppNavigation.txt', touchpadWidth: 1920, touchpadHeight: 1920, status: {
            buttons: window.__buttons ?? 0, leftStick: { x: 0, y: 0 }, rightStick: { x: 0, y: 0 },
            triggers: { left: 0, right: 0 }, gyro: { x: 0, y: 0, z: 0 },
            leftPad: { x: 0, y: 0, touched: true, speed: 0 }, leftPadVelocity: { x: 50, y: 0 },
            rightPad: { x: 0, y: 0, touched: !!window.__swipe, pressure: window.__pressure ?? .063, speed: 0, ...window.__hardware },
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
    const peaks = page.locator('[data-trackpad-fine-tune-page] dl');
    await page.evaluate(() => { window.__swipe = { x: 30, y: 40, peakSpeed: 2500, maxDistance: 8.5 }; });
    await page.getByRole('img', { name: /Live: 20 pixels per second/ }).waitFor();
    assert.deepEqual(await peaks.locator('dd').allTextContents(), ['1000 px/s', '2500 pad px/s', '8.5 pad px']);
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
    assert.deepEqual(await peaks.locator('dd').allTextContents(), ['—', '—', '—']);
    const sub = page.locator('[data-subpage]').last();
    const group = id => sub.locator(`button[data-group="${id}"]`);
    await page.evaluate(() => { window.__swipe = { x: 200, y: 0, maxDistance: 3 }; });
    await peaks.getByText('80 px/s', { exact: true }).waitFor();
    await typeValue(valueRow(sub, 'Edge resting radius'), '96');
    const pulses = () => page.evaluate(() => window.__padFeedback.filter(p => p.handle === 1 && p.side === 2 && p.effect === 2 && p.intensity === 85).length);
    const pressure = async n => { await page.evaluate(v => { window.__pressure = v; }, n); await page.waitForTimeout(170); };
    for (const [width, height] of [[1440, 900], [900, 600]]) {
      await page.setViewportSize({ width, height });
      for (const id of ['speed','smoothing','glide','click']) {
        await group(id).click();
        await page.waitForTimeout(300);
        await page.screenshot({path: `tmp/parity-verification/trackpad-${id}-${width}.png`});
        assert(await sub.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        const preview = await sub.locator('aside').boundingBox();
        const footer = await sub.getByRole('contentinfo').boundingBox();
        assert(preview.x + preview.width <= width && preview.y + preview.height <= footer.y + 1, `${id} preview fits at ${width}`);
        assert(await sub.locator('[data-fine-tune] > section').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        if (id === 'smoothing') {
          await sub.getByText('One Euro smoothing', {exact:true}).first().waitFor();
          assert.equal(await sub.getByText('Trackball decay', {exact:true}).count(), 0);
        }
        if (id === 'glide') {
          assert.equal(await sub.getByText('One Euro smoothing', {exact:true}).count(), 0);
          await sub.getByText(/Live · 32 px\/s/).waitFor();
          await page.evaluate(() => { window.__swipe = null; });
          await sub.getByText(/Last lift · 32 px\/s/).waitFor();
          await page.evaluate(() => { window.__swipe = { x: 200, y: 0, maxDistance: 3 }; });
        }
        if (id === 'click' && width === 1440) {
          await page.evaluate(() => { window.__hardware = { hardwareClick: true, hardwareClicks: 1, lastClickPressure: .065 }; });
          await sub.getByText('Last click ≈ 0.065').waitFor();
          await sub.getByText('Clicked', {exact:true}).waitFor();
          await page.waitForTimeout(200);
          assert.equal(await pulses(), 1);
          await page.evaluate(() => { window.__hardware.hardwareClick = false; });
          await sub.getByText('96% of last click').waitFor();
          await typeValue(valueRow(sub, 'Click pressure'), '0.075');
          await sub.getByText('84% of click pressure').waitFor();
          await pressure(.075);
          await pressure(.07);
          await pressure(.09);
          assert.equal(await pulses(), 2, 'hold and small pressure dips do not repeat');
          await pressure(.063);
          await pressure(.076);
          assert.equal(await pulses(), 3);
          await pressure(.063);
          await sub.getByText('Click 0.075', { exact:true }).waitFor();
        }
      }
    }
    const press = async (bit, duration = 140) => {
      await page.evaluate(b => { window.__buttons = 2 ** b; }, bit);
      await page.waitForTimeout(duration);
      await page.evaluate(() => { window.__buttons = 0; });
      await page.waitForTimeout(180);
    };
    for (const [width, height] of [[1440, 900], [900, 600]]) {
      await page.setViewportSize({ width, height });
      await group('glide').focus();
      await press(0); // D-pad up from Momentum
      assert.equal(await group('smoothing').getAttribute('aria-current'), 'true');
      await press(12); // A enters the selected group
      const focus = () => page.evaluate(() => document.activeElement?.textContent?.slice(0, 45));
      assert.match(await focus(), /^One Euro smoothing/);
      await press(1); // Down to the first numeric setting
      assert.match(await focus(), /^Minimum cutoff frequency/);
      const cutoff = valueRow(sub, 'Minimum cutoff frequency');
      const before = await cutoff.getAttribute('aria-valuenow');
      await press(12); await press(3); await press(13); // Adjust, Right, B
      assert.match(await focus(), /^Minimum cutoff frequency/);
      assert.notEqual(await cutoff.getAttribute('aria-valuenow'), before);
      assert.equal(await group('smoothing').getAttribute('aria-current'), 'true');
    }
    await sub.locator('header .state-button[data-state="unsaved"]').waitFor();
    await press(4);
    await page.locator('.config-menu [data-key="review"]:focus').waitFor();
    await press(12);
    await page.locator('[data-subpage][aria-label$="Review changes"]').waitFor();
    await press(4);
    await page.locator('.config-menu').waitFor();
    await press(13);
    await press(13);
    await page.locator('[data-subpage][aria-label$="Review changes"]').waitFor({state:'detached'});
    assert.match(await page.evaluate(() => document.activeElement?.textContent), /^Minimum cutoff frequency/);
    await page.keyboard.press('m');
    await page.locator('.config-menu').waitFor();
    await page.keyboard.press('m');
    await page.locator('.config-menu').waitFor({ state: 'detached' });
    assert.deepEqual(await page.evaluate(() => window.__actions), []);
    await press(4, 800);
    assert.deepEqual(await page.evaluate(() => window.__actions), ['save', 'apply']);
    assert.equal(await page.locator('.config-menu').count(), 0);
    assert.equal(await group('smoothing').getAttribute('aria-current'), 'true');
    assert.equal(await page.evaluate(() => window.__saved.includes('RIGHT_TOUCHPAD_CLICK_THRESHOLD = 0.075')), true);
    await typeValue(valueRow(sub, 'Lift-off guard'), '220');
    const beforeApply = await page.evaluate(() => window.__saved);
    await press(4);
    await page.locator('.config-menu [data-key="applyOnly"]').click();
    await page.waitForFunction(() => window.__actions.length === 3);
    assert.equal(await page.evaluate(() => window.__saved), beforeApply);
    assert.deepEqual(await page.evaluate(() => window.__actions), ['save', 'apply', 'apply']);
    await sub.locator('header .state-button[data-state="unsaved"]').waitFor();
    await save(page, /TOUCHPAD_LIFT_SPEED = 220/);
    assert.deepEqual(await page.evaluate(() => window.__actions), ['save', 'apply', 'apply', 'save']);
    await press(13);
    await page.locator('[data-subpage]').waitFor({ state: 'detached' });
    const saved = await page.evaluate(() => window.__saved);
    assert.equal(eff(saved, 'TOUCHPAD_EDGE_REST_RADIUS'), '96');
    assert.equal(eff(saved, 'TOUCHPAD_CLICK_DAMPEN_THRESHOLD'), '0.05');
    assert.equal(eff(saved, 'TOUCHPAD_CLICK_DAMPEN'), '1');
    assert(!saved.includes('LEFT_TOUCHPAD_CLICK_THRESHOLD'));
    await page.locator('.section-item').filter({ hasText: 'Left pad' }).click();
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('jsm:open-sheet', { detail: 'mouseFeel' })));
    await page.locator('[data-trackpad-fine-tune-page="right"] [data-group="smoothing"][aria-current="true"]').waitFor();
    console.log('PASS: simulated pad peaks, lift reset, momentum, smoothing navigation, click pressure and haptics, nested Menu and separate save/apply at desktop and minimum sizes');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
