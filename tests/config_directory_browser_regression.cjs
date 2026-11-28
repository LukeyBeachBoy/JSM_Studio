const assert = require('node:assert/strict');
const {chromium} = require('C:/Users/luker/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
(async()=>{
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try {
    const page=await browser.newPage({viewport:{width:900,height:600}}), errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const folder='C:\\Users\\Example user\\AppData\\Roaming\\com.lukeybeachboy.jsmstudio\\jsm-runtime\\profiles-library';
    await page.route('**/src/platform/desktopBridge.ts*',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:await response.text()+`
        desktopBridge.getConfigDirectory=async()=>${JSON.stringify(folder)};
        desktopBridge.openConfigDirectory=async()=>{window.__configFolderOpened=true};
      `});
    });
    await page.goto(process.env.JSM_TEST_URL||'http://127.0.0.1:1425/?mock');
    await page.locator('.app-shell').waitFor();
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('jsm:navigate-page',{detail:'configurations'})));
    const disclosure=page.locator('[data-config-directory]');
    const summary=disclosure.locator('summary');
    for (const viewport of [{width:900,height:600},{width:1440,height:900}]) {
      await page.setViewportSize(viewport);
      await summary.press('Enter');
      assert.equal(await disclosure.locator('p').innerText(),folder);
      const geometry=await disclosure.evaluate(el=>{
        const bounds=el.getBoundingClientRect();
        const header=el.querySelector('summary').getBoundingClientRect();
        const path=el.querySelector('p').getBoundingClientRect();
        const action=el.querySelector('button').getBoundingClientRect();
        return {height:header.height, inset:path.left-bounds.left, top:path.top-header.bottom,
          gap:action.top-path.bottom, bottom:bounds.bottom-action.bottom, overflow:el.scrollWidth-el.clientWidth};
      });
      assert(geometry.height>=44 && geometry.inset>=12 && geometry.top>=8 && geometry.gap>=8 && geometry.bottom>=12,JSON.stringify(geometry));
      assert(geometry.overflow<=1);
      await disclosure.getByRole('button',{name:'Open folder',exact:true}).press('Enter');
      await page.waitForFunction(()=>window.__configFolderOpened);
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>!document.querySelector('[data-config-directory]').open);
      assert(await summary.evaluate(el=>el===document.activeElement),'Back restores focus to the disclosure');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: native config path is visible, wraps at minimum width, and opens the same folder');
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});
