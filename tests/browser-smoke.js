'use strict';

// Optional local verification. All browser requests are intercepted. No account or live draft is used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const extensionSource = path.resolve(__dirname, '../Erban-source-editor');
const fixture = n => path.join(__dirname, 'fixtures/example' + n + '.html');
const sample = '<section><p>首行</p><p><br></p><p>结尾模板</p></section>';
const blank = '<p><span leaf=""><br></span></p>';
const metadata = '<p style="display: none;"><mp-style-type data-value="3"></mp-style-type></p>';

async function main() {
  // Test a disposable build matched only to an intercepted localhost fixture.
  const extension = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'erban-test-'));
  fs.cpSync(extensionSource, extension, { recursive:true });
  const manifestFile = path.join(extension, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  manifest.host_permissions = ['http://localhost/*'];
  for (const asset of manifest.web_accessible_resources) asset.matches = manifest.host_permissions;
  for (const script of manifest.content_scripts) script.matches = manifest.host_permissions;
  fs.writeFileSync(manifestFile, JSON.stringify(manifest));
  const channel=process.env.ERBAN_BROWSER || 'msedge';
  const context = await chromium.launchPersistentContext('', {
    channel, headless: true,
    ignoreDefaultArgs:channel==='chrome'?['--disable-extensions']:[],
    viewport: { width: 1360, height: 820 },
    // Use only Playwright's private pipe and a disposable profile. Chrome's
    // extension test protocol loads the localhost-only build before navigation.
    args: channel==='chrome' ? ['--enable-unsafe-extension-debugging'] :
      ['--disable-extensions-except=' + extension, '--load-extension=' + extension]
  });
  try {
    if (channel==='chrome') {
      const session=await context.browser().newBrowserCDPSession();
      const {id}=await session.send('Extensions.loadUnpacked',{path:extension});
      assert.ok(id);
      if (!context.serviceWorkers().some(w=>w.url().includes(id))) {
        await context.waitForEvent('serviceworker',{predicate:w=>w.url().includes(id),timeout:5000});
      }
      await session.detach();
    }
    await context.route('**/*', route => {
      if (route.request().url().startsWith('chrome-extension://')) return route.continue();
      if (route.request().resourceType() !== 'document') return route.abort();
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body:
        '<!doctype html><div id="edui1"><div id="imageMenu_root"></div></div><div id="title" contenteditable="true">标题</div>' });
    });
    const page = context.pages()[0];
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://localhost/test?screen=appmsg_edit&appmsgid=131&itemidx=2');
    const toolbar = page.locator('.wx-erban-actions');
    await toolbar.waitFor();
    await toolbar.locator('.eb-mark').evaluate(img => img.decode());
    assert.equal(await toolbar.evaluate(el => getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
    const expectTheme = async (mode) => {
      await page.locator('.wx-erban-actions[data-eb-theme="' + mode + '"]').waitFor();
      const open = page.locator('.wx-source-overlay:visible');
      if (await open.count()) {
        await open.locator('[data-mode="' + mode + '"][aria-pressed=true]:visible').waitFor();
        assert.equal(await open.getAttribute('data-eb-theme'),mode);
      }
    };
    const chooseTheme = async mode => {
      await page.locator('.wx-source-header:visible [data-mode="' + mode + '"]').click();
      await expectTheme(mode);
    };
    await expectTheme('dark');
    const source = page.locator('#wsrc-textarea');
    const status = page.locator('#wsrc-status');
    const click = selector => page.locator(selector).click();
    const dragDivider = async (selector,delta) => {
      const grip = page.locator(selector);
      const rect = await grip.boundingBox();
      const x = rect.x + rect.width/2, y = rect.y + rect.height/2;
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x+delta,y,{steps:5});
      await page.mouse.up();
    };
    const more = async selector => {
      await click('#wsrc-more');
      assert.equal(await page.getAttribute('#wsrc-more','aria-expanded'),'true');
      await click(selector);
      assert.equal(await page.locator('#wsrc-extra').isVisible(),false);
    };
    const waitMessage = message => status.filter({ hasText: message }).waitFor();
    const waitReady = () => page.locator('.wx-trim-end-btn:enabled').waitFor();
    const read = () => page.evaluate(() => window.article);
    const load = (html, bounce = false) => page.evaluate(({ html, bounce }) => {
      window.article = html;
      window.bounce = bounce;
      window.writes = 0;
    }, { html, bounce });
    await page.evaluate(blankHTML => {
      window.__MP_Editor_JSAPI__ = {
        invoke(msg) {
          if (msg.apiName === 'mp_editor_get_content') return msg.sucCb({ content: window.article });
          window.writes++;
          window.article = msg.apiParam.content;
          if (window.bounce && !window.article.includes('&#8203;')) window.article += blankHTML;
          msg.sucCb({ success: true });
        }
      };
    }, blank);
    await load(sample + blank + metadata);
    await click('.wx-trim-end-btn');
    await waitReady();
    assert.equal(await read(), sample + metadata);
    await click('.wx-undo-end-btn');
    await waitReady();
    assert.equal(await read(), sample + blank + metadata);
    await click('.wx-trim-end-btn');
    await waitReady();
    await load('切换后的文章');
    await click('.wx-undo-end-btn');
    await waitReady();
    assert.equal(await read(), '切换后的文章');
    assert.equal(await page.evaluate(() => window.writes), 0);
    console.log('PASS 一键清理、撤销及正文变动保护');

    await load(sample + blank + metadata, true);
    await click('.wx-trim-end-btn');
    await waitReady();
    assert.equal(await page.evaluate(() => window.writes), 2);
    assert.match(await read(), /line-height:0/);
    assert.ok((await read()).endsWith(metadata));
    await load(sample + metadata);
    await click('.wx-guard-end-btn');
    await waitReady();
    assert.ok((await read()).includes('&#8203;'));
    const guardHeight = await page.evaluate(() => {
      const div = document.createElement('div');
      div.innerHTML = window.article;
      document.body.appendChild(div);
      const height = div.children[1].getBoundingClientRect().height;
      div.remove();
      return height;
    });
    assert.equal(guardHeight, 0);
    console.log('PASS 模拟补段后仅重试一次、主动防回弹、占位实测高度为 0');

    if (process.env.ERBAN_ARTICLE) {
      const html = fs.readFileSync(process.env.ERBAN_ARTICLE, 'utf8');
      const expected = require('../Erban-source-editor/lib/editor-utils.js').cleanArticleEnd(html);
      assert.equal(expected.changed, 2);
      await load(html);
      await click('.wx-trim-end-btn');
      await waitReady();
      assert.ok(await read() === expected.html);
      await click('.wx-trim-end-btn');
      await waitReady();
      assert.equal(await page.evaluate(() => window.writes), 1);
      await click('.wx-undo-end-btn');
      await waitReady();
      assert.ok(await read() === html);
      console.log('PASS 实际模板一键修复、二次点击不写入、完整撤销');
    }

    await load(sample + blank + metadata);
    await click('.wx-edit-source-btn');
    await waitMessage('已读取');
    const initial = await source.inputValue();
    await click('#wsrc-more');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#wsrc-extra').isVisible(),false);
    assert.equal(await source.isVisible(),true);
    await click('#wsrc-find-open');
    assert.ok(await page.locator('#wsrc-searchbar').isVisible());
    await click('#wsrc-search-close');
    await click('#wsrc-trim');
    assert.ok(!(await source.inputValue()).includes('leaf='));
    assert.equal(await read(), sample + blank + metadata);
    await click('#wsrc-undo');
    assert.equal(await source.inputValue(), initial);
    await more('#wsrc-guard');
    await click('#wsrc-btn-apply');
    await waitMessage('已写入防回弹');
    assert.ok((await read()).startsWith(sample));
    assert.ok((await read()).endsWith(metadata));
    await click('#wsrc-btn-close');
    console.log('PASS 源码清理、撤销、防回弹后写入');

    await click('.wx-edit-source-btn');
    await waitMessage('已读取');
    await source.fill('<p>暂存内容</p>');
    await load('<p>外部修改</p>');
    await click('#wsrc-btn-apply');
    await waitMessage('正文已变动');
    assert.equal(await read(), '<p>外部修改</p>');
    assert.equal(await source.inputValue(), '<p>暂存内容</p>');
    page.once('dialog', d => d.accept());
    await click('#wsrc-btn-close');
    console.log('PASS 冲突时阻止写入并保留源码');

    const original = fs.readFileSync(fixture(1), 'utf8');
    await load(original);
    await page.keyboard.press('Control+Shift+e');
    await waitMessage('已读取');
    await page.locator('#wsrc-missing').filter({ hasText: '10 张' }).waitFor();
    await click('#wsrc-missing');
    const selected = () => source.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd));
    assert.match(await selected(), /^<img /);
    await click('#wsrc-toggle-preview');
    await page.locator('#wsrc-preview-content img').first().waitFor({ state: 'attached' });
    const download = page.waitForEvent('download');
    await more('#wsrc-export');
    assert.equal(fs.readFileSync(await (await download).path(), 'utf8') === original, true);
    await page.locator('#wsrc-import-input').setInputFiles(fixture(2));
    await waitMessage('已导入');
    await page.locator('#wsrc-preview-content [style*="overflow-x"]').first().waitFor({ state: 'attached' });
    await page.locator('#wsrc-missing').waitFor({state:'hidden'});
    if (process.env.ERBAN_SCREENSHOT) await page.screenshot({ path: process.env.ERBAN_SCREENSHOT });
    await source.focus();
    await page.keyboard.press('Control+h');
    await page.fill('#wsrc-find-input', '两头蛇');
    assert.equal(await selected(), '两头蛇');
    await page.fill('#wsrc-replace-input', '测试词');
    await click('#wsrc-replace-all');
    assert.ok((await source.inputValue()).includes('测试词'));
    await click('#wsrc-search-close');
    await more('#wsrc-tighten');
    await waitMessage('已收紧');
    await click('#wsrc-btn-apply');
    await waitMessage('已写入');
    assert.match(await read(), /测试词/);
    assert.match(await read(), /line-height:0/);
    assert.match(await read(), /overflow-x:\s*auto/);
    await click('#wsrc-btn-close');
    console.log('PASS 两篇夹具、图片定位、导入导出、预览、替换、收紧及写入');

    const reprint = process.env.ERBAN_REPRINT ? fs.readFileSync(process.env.ERBAN_REPRINT, 'utf8') :
      '<p>这里复制正文</p><section><hr><p>来源：Source</p><p>编辑：YourName</p><hr><p>转载内容仅代表作者观点</p></section>' +
      '<section>近期热门文章Top10</section><p><a href="https://example.org/test">第一篇</a></p><p><br></p>';
    await load(sample + metadata);
    await page.evaluate(raw => {
      const native = document.createElement('button');
      native.title = '模板';
      native.textContent = '模板';
      native.onclick = () => {
        const panel = document.createElement('div');
        panel.className = 'weui-desktop-dialog';
        panel.innerHTML = '<article class="template-card"><h3>12 月 Top10</h3><div class="template-preview"></div></article>' +
          '<article data-template-name="相关阅读"><template><p>普通模板文字</p></template></article>';
        panel.querySelector('.template-preview').innerHTML = raw;
        document.body.appendChild(panel);
      };
      document.querySelector('#edui1').appendChild(native);
    }, reprint);
    await click('.wx-template-btn');
    await click('#eb-open-native');
    await page.locator('.weui-desktop-dialog').waitFor();
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('.weui-desktop-dialog').remove());
    await click('.wx-template-btn');
    await page.locator('#eb-templates option').filter({ hasText:'12 月 Top10' }).first().waitFor({state:'attached'});
    await page.selectOption('#eb-templates',{label:'微信模板库 · 相关阅读'});
    assert.equal(await page.locator('#eb-result').innerText(),'普通模板文字');
    assert.equal(await page.locator('#eb-fields').isVisible(),false);
    await page.selectOption('#eb-templates',{label:'微信模板库 · 12 月 Top10'});
    await page.fill('#eb-source','转载来源甲');
    await page.fill('#eb-editor','李编辑');
    await page.fill('#eb-qr','https://example.org/qr.png');
    assert.equal(await page.locator('#eb-result img[alt="来源二维码"]').count(),1);
    const beforeTheme = await page.locator('#eb-result').innerHTML();
    const toolGrip = page.locator('.eb-sheet .eb-splitter');
    await click('.eb-sheet .eb-collapse');
    assert.ok((await page.locator('.eb-sheet .wx-source-header').boundingBox()).width <= 66);
    const start = (await page.locator('.eb-sample').boundingBox()).width;
    await dragDivider('.eb-sheet .eb-splitter',130);
    const narrow = (await page.locator('.eb-sample').boundingBox()).width;
    assert.ok(Math.abs(start-narrow-130) <= 1);
    await toolGrip.press('ArrowLeft');
    assert.equal((await page.locator('.eb-sample').boundingBox()).width,narrow+12);
    await toolGrip.press('Home');
    await click('.eb-sheet .eb-fit');
    for (const [width,height] of Object.entries(require('../Erban-source-editor/lib/layout.js').devices)) {
      await page.selectOption('.eb-sheet .eb-device',width);
      const screen = await page.locator('.eb-scroll').evaluate(el => {
        const outer = el.parentElement.getBoundingClientRect(), rect = el.getBoundingClientRect();
        return [el.clientWidth, el.clientHeight, rect.width/rect.height,
          rect.width <= outer.width + 1 && rect.height <= outer.height + 1];
      });
      assert.equal(screen[0],Number(width));
      assert.equal(screen[1],height);
      assert.ok(Math.abs(screen[2]-Number(width)/height)<.001 && screen[3]);
    }
    await toolGrip.dblclick();
    assert.equal((await page.locator('.eb-sample').boundingBox()).width,start);
    assert.equal(await page.locator('#eb-result').innerHTML(),beforeTheme);
    await chooseTheme('light');
    assert.equal(await page.locator('#eb-result').innerHTML(),beforeTheme);
    const iconURL = await toolbar.locator('.eb-mark').getAttribute('src');
    const popup = await context.newPage();
    popup.setDefaultTimeout(5000);
    await popup.goto(new URL('/popup.html',iconURL).href);
    await popup.locator('body[data-eb-theme="light"]').waitFor();
    await popup.locator('[data-mode="dark"]').click();
    await expectTheme('dark');
    await popup.close();
    await click('.eb-sheet .eb-dim-preview');
    assert.notEqual(await page.locator('.eb-sample .wx-source-phone-frame').evaluate(el => getComputedStyle(el).filter),'none');
    assert.equal(await page.locator('#eb-result').innerHTML(),beforeTheme);
    await click('.eb-sheet .eb-dim-preview');
    assert.equal(await page.inputValue('#eb-qr'),'https://example.org/qr.png');
    await click('#eb-original');
    await click('.eb-sheet [data-page="history"]');
    await click('.eb-sheet [data-page="code"]');
    const draft = await source.inputValue();
    assert.equal(await page.inputValue('.wx-source-dialog .eb-device'),'430');
    assert.equal(await page.getAttribute('.wx-source-dialog .eb-fit','aria-pressed'),'true');
    assert.equal(await page.getAttribute('.wx-source-dialog .eb-collapse','aria-expanded'),'false');
    if (!await page.isChecked('#wsrc-toggle-preview')) await click('#wsrc-toggle-preview');
    const originalWidth = (await page.locator('#wsrc-preview-panel').boundingBox()).width;
    await dragDivider('.wx-source-dialog .eb-splitter',-64);
    assert.equal((await page.locator('#wsrc-preview-panel').boundingBox()).width,originalWidth+64);
    await page.locator('.wx-source-dialog .eb-splitter').press('Enter');
    await click('.wx-source-dialog .eb-collapse');
    await click('.wx-source-dialog .eb-fit');
    await page.selectOption('.wx-source-dialog .eb-device','390');
    assert.equal(await source.inputValue(),draft);
    console.log('PASS 双栏拖动、键盘调宽、双击复位、收起导航、六种手机尺寸及源码隔离');
    const night = await page.locator('.eb-code-area').evaluate(el => getComputedStyle(el).backgroundColor);
    await chooseTheme('light');
    assert.notEqual(await page.locator('.eb-code-area').evaluate(el => getComputedStyle(el).backgroundColor),night);
    assert.equal(await source.inputValue(),draft);
    await click('#wsrc-check');
    await expectTheme('light');
    assert.equal(await page.getAttribute('.eb-sheet .eb-fit','aria-pressed'),'false');
    assert.equal(await page.inputValue('.eb-sheet .eb-device'),'390');
    await click('.eb-sheet [data-page="template"]');
    await chooseTheme('dark');
    assert.equal(await page.getAttribute('#eb-original','aria-pressed'),'true');
    assert.equal(await page.inputValue('#eb-editor'),'李编辑');
    assert.equal(await page.inputValue('#eb-source'),'转载来源甲');
    assert.equal(await page.locator('#eb-source-fields').isVisible(),false);
    assert.doesNotMatch(await page.locator('#eb-result').innerHTML(),/转载来源甲|转载内容|来源二维码/);
    for (const width of [390,680,960,1360]) {
      await page.setViewportSize({width,height:width < 960 ? 670 : 820});
      assert.equal(await page.locator('.wx-source-dialog').isVisible(),false);
      for (const selector of ['.eb-sheet','.eb-controls','.eb-sheet > header','.eb-sheet > footer']) {
        assert.ok(await page.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1), selector + ' at ' + width);
      }
      if (width <= 740) {
        await click('#eb-expand');
        assert.ok(await page.locator('#eb-result').isVisible());
        assert.equal(await page.locator('.eb-controls').isVisible(),false);
        await click('#eb-expand');
        assert.equal(await page.inputValue('#eb-editor'),'李编辑');
      }
      await page.locator('#eb-confirm').click({trial:true});
    }
    if (process.env.ERBAN_PANEL_SCREENSHOT) {
      await page.locator('.eb-sheet').screenshot({path:process.env.ERBAN_PANEL_SCREENSHOT, animations:'disabled',
        style:'.wx-source-toast{display:none!important}'});
    }
    await click('#eb-confirm');
    assert.ok((await source.inputValue()).includes('编辑：李编辑'));
    assert.equal(await read(),sample + metadata);
    await click('#wsrc-undo');
    await click('#wsrc-template');
    assert.equal(await page.inputValue('#eb-editor'),'');
    assert.equal(await page.inputValue('#eb-qr'),'');
    await page.fill('#eb-editor','王编辑');
    await page.fill('#eb-source','转载来源乙');
    await click('#eb-confirm');
    assert.match(await source.inputValue(),/来源：转载来源乙/);
    await click('#wsrc-btn-apply');
    await waitMessage('已写入');
    assert.ok((await read()).endsWith(metadata));
    await click('#wsrc-template');
    await page.locator('#eb-confirm').filter({hasText:'替换已有结尾'}).waitFor();
    await click('#eb-original');
    await page.fill('#eb-editor','编辑乙');
    await click('#eb-confirm');
    assert.equal((await source.inputValue()).match(/近期热门文章Top10/g).length,1);
    assert.doesNotMatch(await source.inputValue(),/转载来源乙|转载内容仅代表作者观点/);
    await click('#wsrc-history');
    await page.locator('#eb-versions button').first().waitFor();
    await click('#eb-confirm');
    assert.equal(await source.inputValue(),sample + metadata);
    console.log('PASS 读取已关闭的模板库卡片、转载与原创切换、替换与恢复写入前版本');

    await click('#wsrc-template');
    await page.locator('#eb-manage summary').click();
    await page.fill('#eb-template-name','本月模板');
    await page.fill('#eb-paste',reprint);
    await click('#eb-save-template');
    await page.locator('#eb-message').filter({ hasText:'已保存到本机' }).waitFor();
    assert.match(await page.locator('#eb-templates option:checked').textContent(),/本月模板/);
    await click('#eb-back');
    await source.fill('<p>第一段</p>\n<p><span>这里复制正文</span></p>\n<p>最后一段</p>');
    await click('#wsrc-check');
    await click('#eb-issues button');
    assert.equal(await selected(),'这里复制正文');
    if (!await page.isChecked('#wsrc-toggle-preview')) await click('#wsrc-toggle-preview');
    await click('#wsrc-preview-content span');
    assert.equal(await selected(),'<span>这里复制正文</span>');
    await source.evaluate(el => el.setSelectionRange(el.value.indexOf('最后'),el.value.indexOf('最后')));
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('#wsrc-preview-content .eb-located').textContent(),'最后一段');
    await click('#wsrc-btn-apply');
    await waitMessage('已写入');
    assert.doesNotMatch(await read(),/data-eb-source|data-eb-end|eb-located/);
    await click('#wsrc-btn-close');
    console.log('PASS 本机模板保存、排版体检、源码预览双向定位与写入隔离');

    const reprintBody = [
      '<section style="font-size:16px;line-height:1.75;text-align:justify">',
      '<p>正常正文<span style="font-size:16px">与行内文字</span></p>',blank,
      '<p style="text-indent:2em;line-height:1.5;margin:8px 0 24px;text-align:center">正文里有<span style="font-size:15px">局部字号</span></p>',
      '<p>前面缺空行</p>',blank,blank,
      '<h3 style="font-size:16px;margin:0;text-align:center">一行小标题</h3>',blank,
      '<p style="text-align:left"><img width="80" src="https://example.org/test.png"></p>',
      '<figcaption style="color:#888;font-size:14px;text-align:center">这是一条需要按照手机实际宽度决定对齐方式的图注</figcaption>',blank,
      '<p style="text-align:center"><strong>待确认的标题</strong></p>',blank,
      '<p style="text-align:center"><img width="80" src="https://example.org/test.png"></p>',
      '<p style="color:#bb3344;text-align:left;font-size:15px">下方图注</p>',
      '</section>',
      '<p>编辑：甲</p><section>近期热门文章Top10</section><p><a href="https://example.org">1. 末尾推荐</a></p>',metadata
    ].join('');
    await load(reprintBody);
    await click('.wx-edit-source-btn');
    await waitMessage('已读取');
    const unedited = await source.inputValue();
    await click('#wsrc-check');
    await click('#eb-rules');
    const report = page.locator('#eb-report');
    const results = await report.innerText();
    for (const label of ['段前距 8px','段后距 24px','缺 1 行','有 2 行','字号 15px','行距 1.5',
      '首行缩进','应两端对齐','图片应居中','图注应使用灰色','应居中']) assert.ok(results.includes(label),label+' '+results);
    assert.doesNotMatch(results,/正常正文|编辑：甲|末尾推荐/);
    assert.match(await page.innerText('#eb-coverage'),/已排除 Top10/);
    const card = text => report.locator('.eb-rule-card').filter({hasText:text});
    await card('待确认的标题').locator('select').selectOption('heading');
    assert.equal(await card('待确认的标题').count(),0);
    await page.selectOption('.eb-sheet .eb-device','320');
    assert.match(await card('按照手机实际宽度').innerText(),/2 行，应两端对齐/);
    await page.selectOption('.eb-sheet .eb-device','430');
    assert.equal(await card('按照手机实际宽度').count(),0);
    await page.setViewportSize({width:390,height:680});
    await click('#eb-expand');
    await page.selectOption('.eb-sheet .eb-device','320');
    await click('#eb-expand');
    await click('#eb-basic');
    await click('#eb-rules');
    assert.match(await card('按照手机实际宽度').innerText(),/2 行，应两端对齐/);
    await page.setViewportSize({width:1360,height:820});
    await click('#eb-all');
    assert.equal(await card('正常正文').count(),1);
    await card('局部字号').locator('.eb-rule-jump').click();
    assert.match(await selected(),/局部字号/);
    assert.equal(await source.inputValue(),unedited);
    assert.equal(await read(),reprintBody);
    assert.equal(await page.evaluate(() => window.writes),0);
    console.log('PASS 转载规范、嵌套样式、段间空行、多宽度图注、类型纠正、模板排除与只读定位');

    await click('#wsrc-check');
    const bodyCard = card('局部字号');
    const selectedFixes = report.locator('input[data-fix]:checked');
    assert.equal(await page.isDisabled('#eb-fix-selected'),true);
    await bodyCard.locator('.eb-pick-row').check();
    assert.equal(await selectedFixes.count(),6);
    assert.equal(await page.isDisabled('#eb-fix-all'),true);
    await click('#eb-clear-picks');
    assert.equal(await selectedFixes.count(),0);
    await page.selectOption('#eb-pick-kind','gap');
    assert.equal(await selectedFixes.count(),2);
    await page.selectOption('#eb-pick-kind','size');
    assert.equal(await selectedFixes.count(),3);
    await click('#eb-clear-picks');
    await bodyCard.locator('[data-kind="size"]').check();
    assert.equal(await bodyCard.locator('.eb-pick-row').evaluate(el=>el.indeterminate),true);
    const localSize = selector => page.locator(selector+' span').filter({hasText:'局部字号'}).evaluate(el=>getComputedStyle(el).fontSize);
    assert.equal(await localSize('#eb-result'),'15px');
    await click('#eb-after');
    assert.equal(await localSize('#eb-proof'),'16px');
    assert.equal(await page.isVisible('#eb-result'),false);
    assert.equal(await source.inputValue(),unedited);
    assert.equal(await page.evaluate(() => window.writes),0);
    await click('#eb-before');
    assert.equal(await localSize('#eb-result'),'15px');
    await click('#eb-after');
    await click('#eb-fix-selected');
    await waitMessage('已修复 1 项');
    assert.equal(await source.inputValue(),unedited.replace('font-size:15px','font-size:16px'));
    assert.equal(await read(),reprintBody);
    assert.equal(await page.evaluate(() => window.writes),0);
    await click('#wsrc-undo');
    assert.equal(await source.inputValue(),unedited);
    await click('#wsrc-check');
    await click('#eb-all');
    assert.equal(await card('下方图注').locator('[data-fix]').count(),0);
    const tail = unedited.slice(unedited.indexOf('<p>编辑：甲'));
    await click('#eb-after');
    assert.equal(await page.isVisible('#eb-proof'),true);
    await page.selectOption('.eb-sheet .eb-device','390');
    assert.equal(await page.isVisible('#eb-proof'),false);
    await page.selectOption('.eb-sheet .eb-device','320');
    assert.equal(await source.inputValue(),unedited);
    await click('#eb-fix-all');
    await waitMessage('已修复');
    const fixed = await source.inputValue();
    assert.ok(fixed.endsWith(tail));
    assert.ok(fixed.includes('color:#bb3344;text-align:left;font-size:15px'));
    assert.doesNotMatch(fixed,/data-eb-source|data-eb-end/);
    assert.equal(await read(),reprintBody);
    await click('#wsrc-check');
    assert.equal(await report.locator('[data-fix]').count(),0,await report.innerText());
    assert.equal(await page.isVisible('#eb-fix-all'),false);
    await card('下方图注').locator('select').selectOption('caption');
    await card('下方图注').locator('.eb-pick-row').check();
    assert.equal(await selectedFixes.count(),3);
    await click('#eb-fix-selected');
    assert.match(await source.inputValue(),/color:#888;text-align:center;font-size:14px/);
    await click('#wsrc-check');
    assert.equal(await card('下方图注').count(),0);
    await click('#eb-back');
    await click('#wsrc-undo');
    assert.equal(await source.inputValue(),fixed);
    assert.equal(await page.evaluate(() => window.writes),0);
    await click('#wsrc-btn-apply');
    await waitMessage('已写入编辑器');
    await click('#wsrc-btn-close');
    assert.equal(await page.evaluate(() => window.writes),1);
    assert.match(await read(),/margin-bottom:0/);
    assert.match(await read(),/mp-style-type data-value="3"/);
    console.log('PASS 逐项、整段与同类勾选，全文修复排除疑似项，确认图注，复查、撤销与手动应用');

    const resize = '<figcaption style="font-size:22px;line-height:1.75;text-align:left;color:#888"><span leaf="">修改字号之前图注会换行但修复后只剩一行</span></figcaption>';
    await load(resize);
    await click('.wx-edit-source-btn');
    await waitMessage('已读取');
    await click('#wsrc-check');
    await page.selectOption('.eb-sheet .eb-device','320');
    assert.match(await report.innerText(),/2 行，应两端对齐/);
    await click('#eb-fix-all');
    assert.match(await source.inputValue(),/font-size:14px;line-height:1.75;text-align:center/);
    await click('#wsrc-undo');
    await click('#wsrc-check');
    await page.selectOption('#eb-pick-kind','size');
    await click('#eb-after');
    assert.equal(await page.locator('#eb-proof figcaption').evaluate(el=>getComputedStyle(el).fontSize),'14px');
    assert.equal(await page.locator('#eb-proof figcaption').evaluate(el=>getComputedStyle(el).textAlign),'left');
    await click('#eb-fix-selected');
    assert.match(await source.inputValue(),/font-size:14px;line-height:1.75;text-align:left/);
    await click('#wsrc-undo');
    await click('#wsrc-check');
    await page.locator('#wsrc-textarea').evaluate(el=>{ el.value+='<p>外部变动</p>'; });
    await click('#eb-fix-all');
    assert.match(await page.innerText('#eb-message'),/正文状态已变化/);
    await click('#eb-back');
    assert.match(await source.inputValue(),/外部变动/);
    assert.equal(await page.evaluate(() => window.writes),0);
    await click('#wsrc-btn-close');
    console.log('PASS 图注缩小后重新测量行数，指定修复保持对齐不变，阻止过期修复');

    if (process.env.ERBAN_ARTICLE) {
      const article = fs.readFileSync(process.env.ERBAN_ARTICLE, 'utf8');
      await load(article);
      await click('.wx-edit-source-btn');
      await waitMessage('已读取');
      await click('#wsrc-check');
      await click('#eb-rules');
      assert.match(await report.innerText(),/段后距 24px/);
      const original = await source.inputValue();
      const rules = await report.locator('[data-fix]').count();
      assert.ok(rules>0);
      await click('#eb-fix-all');
      await waitMessage('已修复');
      const out = await source.inputValue();
      const {bodyEnd} = require('../Erban-source-editor/lib/publishing.js');
      assert.equal(out.slice(bodyEnd(out)),original.slice(bodyEnd(original)));
      await click('#wsrc-check');
      assert.equal(await report.locator('[data-fix]').count(),0);
      await click('#eb-back');
      await click('#wsrc-undo');
      assert.equal(await source.inputValue(),original);
      await click('#wsrc-btn-close');
      assert.equal(await read(),article);
      assert.equal(await page.evaluate(() => window.writes),0);
      console.log('PASS 实际转载稿修复 '+rules+' 项，完整保留结尾、复查和撤销，未写回正文');
    }

    await require('./compose-browser.js')(page);
    await page.evaluate(() => {
      delete window.__MP_Editor_JSAPI__;
      document.querySelector('#edui1').replaceChildren();
    });
    await click('.wx-edit-source-btn');
    await waitMessage('读取失败');
    assert.equal(await page.locator('#wsrc-btn-apply').isDisabled(), true);
    assert.equal(await page.locator('#title').innerText(), '标题');
    await click('#wsrc-btn-close');
    await page.evaluate(html => {
      const editor = document.createElement('div');
      editor.className = 'ProseMirror';
      editor.contentEditable = true;
      editor.innerHTML = html;
      document.body.appendChild(editor);
    }, sample + blank);
    await click('.wx-trim-end-btn');
    await waitReady();
    assert.equal(await page.locator('.ProseMirror').innerHTML(), sample);
    await click('.wx-edit-source-btn');
    await waitMessage('已读取');
    await chooseTheme('light');
    await click('.wx-source-dialog .eb-collapse');
    if (!await page.isChecked('#wsrc-toggle-preview')) await click('#wsrc-toggle-preview');
    await page.selectOption('.wx-source-dialog .eb-device','375');
    await click('.wx-source-dialog .eb-fit');
    await page.locator('.wx-source-dialog .eb-splitter').press('Home');
    await page.reload();
    await expectTheme('light');
    await click('.wx-edit-source-btn');
    await page.locator('.wx-source-dialog .eb-collapse[aria-expanded=false]').waitFor();
    assert.equal(await page.inputValue('.wx-source-dialog .eb-device'),'375');
    assert.equal(await page.getAttribute('.wx-source-dialog .eb-fit','aria-pressed'),'true');
    assert.equal(await page.getAttribute('.wx-source-dialog .eb-splitter','aria-valuenow'),'282');
    console.log('PASS 默认黑夜、日夜切换、跨面板同步、保留输入及刷新记忆');
    assert.deepEqual(errors, []);
    console.log('PASS 工具栏重建、读取失败锁定、DOM 回退和标题保护');
  } finally {
    await context.close();
    fs.rmSync(extension, {recursive:true, force:true});
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
