'use strict';
// Platform and keyboard simulation in Chromium. Does not substitute for native OS tests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const fs=require('node:fs');

async function main() {
  const root=path.resolve(__dirname,'../Erban-source-editor');
  const m=require(path.join(root,'manifest.json'));
  const files=[m.background.service_worker,m.action.default_popup,...Object.values(m.icons),
    ...Object.values(m.action.default_icon),...m.content_scripts.flatMap(s=>s.js.concat(s.css||[]))];
  for (const asset of files) {
    let base=root;
    for (const name of asset.split('/')) {
      assert.ok(fs.readdirSync(base).includes(name),'case-sensitive file missing '+asset);
      base=path.join(base,name);
    }
  }
  const url=pathToFileURL(process.argv[2]).href;
  const browser=await chromium.launch({headless:true,channel:process.env.ERBAN_BROWSER||'msedge'});
  try {
    for (const platform of ['Win32','MacIntel','Linux x86_64']) {
      const page=await browser.newPage();
      page.setDefaultTimeout(4000);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route(/^https?:/,route=>{errors.push('unexpected network');return route.abort();});
      await page.addInitScript(value=>Object.defineProperty(navigator,'platform',{get:()=>value}),platform);
      await page.goto(url);
      const styled=page.locator('#demo-body p').filter({hasText:'真空中的光速'});
      const original=await styled.textContent();
      await styled.locator('[leaf]').evaluate(el=>{
        el.closest('[contenteditable]').focus();
        getSelection().selectAllChildren(el);
      });
      await page.click('[data-tool="highlight"]');
      await page.locator('.wx-source-toast').filter({hasText:'已标记'}).waitFor();
      assert.equal(await styled.locator('[style*="background-color"]').textContent(),'真空中的光速');
      await page.click('[data-tool="clear"]');
      await page.locator('.wx-source-toast').filter({hasText:'已清除'}).waitFor();
      assert.equal(await styled.textContent(),original);
      assert.equal(await styled.locator('strong,[style*="background-color"]').count(),0);
      await page.click('.eb-undo-format');
      await page.locator('.wx-source-toast').filter({hasText:'已撤销'}).waitFor();
      assert.equal(await styled.locator('strong').textContent(),'真空中的光速');
      const sample=page.locator('#demo-body p').filter({hasText:'选中 x2'}).first();
      await sample.evaluate(p=>{
        p.closest('[contenteditable]').focus();
        const node=p.firstChild,at=node.data.indexOf('H2O')+1;
        getSelection().setBaseAndExtent(node,at,node,at+1);
      });
      await page.click('[data-tool="sub"]');
      assert.match(await sample.innerText(),/H₂O/);
      await page.click('[data-tool="baseline"]');
      assert.match(await sample.innerText(),/H2O/);
      const mac=platform==='MacIntel';
      const mod=mac?'Meta':'Control';
      await page.keyboard.press(mod+'+Shift+e');
      await page.locator('#wsrc-textarea:not([readonly])').waitFor();
      assert.ok((await page.getAttribute('#wsrc-find-open','title')).includes(mac?'⌘':'Ctrl'));
      await page.keyboard.press(mod+'+f');
      await page.locator('#wsrc-find-input:focus').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('#wsrc-textarea').focus();
      await page.keyboard.press(mac?'Meta+Alt+f':'Control+h');
      await page.locator('#wsrc-replace-input:focus').waitFor();
      await page.keyboard.press(mod+'+Shift+e');
      await page.locator('.wx-source-overlay').waitFor({state:'hidden'});
      await page.dblclick('#demo-body svg');
      await page.fill('#ec-formula','a^2+b^2=c^2');
      await page.click('#eb-confirm:enabled');
      await page.locator('.wx-source-overlay').waitFor({state:'hidden'});
      assert.equal(await page.getAttribute('#demo-body svg','aria-label'),'a^2+b^2=c^2');
      await page.dblclick('#demo-body [data-eb-kind="references"] strong');
      await page.locator('#ec-total').filter({hasText:'4 条'}).waitFor();
      await page.reload();
      await page.click('[data-tool=highlight-colors]');
      const picker=page.locator('#erban-ink input[type=color]');
      await picker.evaluate(input=>{
        input.value='#ace5f9';
        input.dispatchEvent(new Event('input',{bubbles:true}));
      });
      assert.equal(await page.inputValue('#erban-ink input[type=text]'),'#ACE5F9');
      assert.equal(await page.locator('.et-apply-ink').textContent(),'设为笔色');
      await page.click('.et-apply-ink');
      assert.equal(await styled.locator('[style*="background-color"]').count(),0);
      await page.reload();
      await page.waitForFunction(()=>document.querySelector('[data-tool=highlight]')?.title.includes('#ACE5F9'));
      await styled.locator('[leaf]').evaluate(el=>{
        el.closest('[contenteditable]').focus();
        getSelection().selectAllChildren(el);
      });
      await page.click('[data-tool=highlight]');
      await page.locator('.wx-source-toast').filter({hasText:'已标记'}).waitFor();
      assert.equal(await styled.locator('[style*="background-color"]').evaluate(n=>n.style.backgroundColor),'rgb(172, 229, 249)');
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('PASS',platform,'选色和刷新记忆、荧光笔、清格式与撤销、下标与还原、模拟快捷键、双击公式更新与文献回填，无外部请求');
    }
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
