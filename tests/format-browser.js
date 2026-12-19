'use strict';
const assert=require('node:assert/strict');

module.exports=async function formatBrowser(page,{editor,tool,select}) {
  const set=html=>editor.evaluate((el,html)=>{
    el.innerHTML=html; window.article=el.innerHTML;window.writes=0;
  },html);
  const read=()=>page.evaluate(()=>window.article);
  const writes=()=>page.evaluate(()=>window.writes);
  const notice=msg=>page.locator('.wx-source-toast').filter({hasText:msg}).waitFor();
  await editor.evaluate(el=>{
    window.normalInput=el.oninput;
    window.formatEvents=[];
    el.oninput=e=>{
      window.formatEvents.push(e.inputType);
      if (e.inputType==='formatRemove') el.innerHTML=window.article='<p>前后</p>';
      else el.innerHTML=window.article;
    };
  });

  await set('<p>前<strong>保留文字</strong>后</p>');
  await select(0,1,5);
  await tool('clear');
  await page.waitForTimeout(450);
  assert.equal(await editor.innerText(),'前保留文字后');
  assert.equal(await read(),'<p>前保留文字后</p>');
  assert.deepEqual(await page.evaluate(()=>window.formatEvents),[]);
  await notice('已清除');
  assert.equal(await writes(),1);
  await page.locator('.wx-source-toast .eb-undo-format').click();
  await notice('已撤销');
  assert.equal(await read(),'<p>前<strong>保留文字</strong>后</p>');
  console.log('PASS 清格式绕开会删除选中文字的命令，支持一次撤销');

  await set('<p style="line-height:1.75">左<span leaf="">A&amp;B😊</span>右</p><p>A&amp;B😊</p>');
  await select(0,1,6);
  await tool('highlight');
  await notice('已标记');
  const color=await editor.locator('p:first-child [leaf]').evaluate(n=>getComputedStyle(n.parentElement).backgroundColor);
  assert.equal(color,'rgb(255, 239, 153)');
  assert.equal(await editor.locator('p:last-child').innerHTML(),'A&amp;B😊');
  assert.equal(await page.evaluate(()=>getSelection().toString()),'A&B😊');
  await tool('clear');
  await notice('已清除');
  assert.equal(await editor.locator('p:first-child').textContent(),'左A&B😊右');
  assert.equal(await editor.locator('p:first-child [leaf]').count(),1);
  assert.equal(await editor.locator('p:first-child [style*="background"]').count(),0);
  assert.deepEqual(await page.evaluate(()=>window.formatEvents),[]);
  console.log('PASS 荧光笔保留实体、表情、重复文字与选区，可直接再清格式');

  const palette=page.locator('#erban-ink');
  const hex=palette.locator('input[type=text]');
  const marked=editor.locator('[style*="background-color"]');
  const paint=()=>marked.evaluate(n=>n.style.backgroundColor);
  await set('<p>前<strong style="color:red"><span leaf="">重点文字</span></strong>后</p>');
  const plain=await read();
  await select(0,1,5);
  await tool('highlight-colors');
  assert.equal(await palette.locator('[data-ink]').count(),12);
  await palette.locator('[data-ink="#bcf0da"]').click();
  await notice('已标记');
  assert.equal(await paint(),'rgb(188, 240, 218)');
  assert.equal(await page.evaluate(()=>getSelection().toString()),'重点文字');
  await tool('highlight-colors');
  await hex.fill('#BAD');
  assert.equal(await palette.locator('.et-apply-ink').isDisabled(),true);
  await hex.fill('aAbBeE');
  assert.equal(await writes(),1);
  const priorNotice=await page.locator('.wx-source-toast').elementHandle();
  await hex.press('Enter');
  await page.waitForFunction(el=>!el.isConnected,priorNotice);
  await notice('已标记');
  assert.equal(await writes(),2);
  assert.match(await page.getAttribute('[data-tool=highlight]','title'),/#AABBEE/);
  assert.equal(await paint(),'rgb(170, 187, 238)');
  assert.equal(await marked.count(),1);
  await tool('highlight-colors');
  await palette.locator('.et-no-ink').click();
  await notice('已移除高亮');
  assert.equal(await read(),plain);
  assert.equal(await writes(),3);
  await page.locator('.wx-source-toast .eb-undo-format').click();
  await notice('已撤销');
  assert.equal(await paint(),'rgb(170, 187, 238)');
  assert.equal(await page.evaluate(()=>getSelection().toString()),'重点文字');
  console.log('PASS 预设色和自定义色保持选区，移除高亮保留加粗和字色并可撤销');

  await tool('highlight-colors');
  await hex.fill('123456');
  await hex.press('Escape');
  assert.equal(await palette.isVisible(),false);
  assert.equal(await page.evaluate(()=>getSelection().toString()),'重点文字');
  assert.equal(await writes(),4);
  await tool('highlight-colors');
  await editor.evaluate(el=>el.querySelector('p').append('新内容'));
  await palette.locator('[data-ink="#82c4fa"]').click();
  await notice('正文已变化');
  assert.equal(await writes(),4);
  assert.equal(await editor.textContent(),'前重点文字后新内容');
  await page.locator('#title').click();
  await tool('highlight-colors');
  assert.equal(await palette.locator('.et-no-ink').isDisabled(),true);
  await palette.locator('[data-ink="#ffcdd6"]').click();
  assert.equal(await writes(),4);
  assert.match(await page.getAttribute('[data-tool=highlight]','title'),/#FFCDD6/);
  await set('<p>只标两字</p>');
  await select(0,2,4);
  await tool('highlight');
  await notice('已标记');
  assert.equal(await marked.textContent(),'两字');
  assert.equal(await paint(),'rgb(255, 205, 214)');
  await tool('highlight');
  await notice('选区已使用该颜色');
  assert.equal(await writes(),1);
  console.log('PASS 取消、正文变更、无选区和重复选色均不写入，单击荧光笔使用上次颜色');

  await set('<p>前<b>保留文字</b>后</p>');
  const original=await read();
  await editor.evaluate(el=>{
    window.normalInvoke=window.__MP_Editor_JSAPI__.invoke;
    window.__MP_Editor_JSAPI__.invoke=msg=>{
      if (msg.apiName==='mp_editor_get_content' || window.writes) return window.normalInvoke(msg);
      window.writes++;
      el.innerHTML=window.article='<p>前后</p>';
      msg.sucCb({success:true});
    };
  });
  await select(0,1,5);
  await tool('clear');
  await notice('已恢复原文');
  assert.equal(await read(),original);
  assert.equal(await editor.innerHTML(),original);
  assert.equal(await writes(),2);
  console.log('PASS 微信错误丢弃选区时复查原稿，受保护地恢复一次');

  await editor.evaluate(el=>{
    window.writes=0;
    window.__MP_Editor_JSAPI__.invoke=msg=>{
      if (msg.apiName==='mp_editor_get_content') return window.normalInvoke(msg);
      window.writes++;
      el.innerHTML=window.article='<p>前后</p>';
      setTimeout(()=>{
        el.innerHTML=window.article='<p>其他人的新修改</p>';
        el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));
      },100);
      msg.sucCb({success:true});
    };
  });
  await select(0,1,5);
  await tool('clear');
  await notice('历史版本');
  assert.equal(await read(),'<p>其他人的新修改</p>');
  assert.equal(await writes(),1);
  await editor.evaluate(el=>{
    window.__MP_Editor_JSAPI__.invoke=window.normalInvoke;
    el.oninput=window.normalInput;
  });
  console.log('PASS 出现新编辑时禁止自动恢复和覆盖');

  await set('<p>开头<b>重点</b></p>\n<p><img data-src="https://example.org/pic"><a href="https://example.org"><em>链接</em></a>结束</p>');
  await editor.evaluate(el=>{
    el.focus();
    getSelection().setBaseAndExtent(el.querySelector('b').firstChild,0,el.querySelector('em').firstChild,2);
  });
  await tool('clear');
  await notice('已清除');
  assert.equal(await read(),'<p>开头重点</p>\n<p><img data-src="https://example.org/pic"><a href="https://example.org">链接</a>结束</p>');
  await editor.evaluate(el=>{el.innerHTML+='<p>刚刚输入</p>';});
  await page.locator('.eb-undo-format').click();
  await notice('未覆盖');
  assert.equal(await writes(),1);
  await select(0,0,2);
  await tool('highlight');
  await notice('已取消写入');
  assert.equal(await writes(),1);
  assert.equal(await editor.locator('p').last().innerText(),'刚刚输入');
  console.log('PASS 跨段清格式保留图片和链接，撤销与荧光笔不覆盖未同步的新输入');
  await set('<p>普通文字</p>');
  await select(0,0,4);
  await tool('clear');
  await notice('没有可清除');
  assert.equal(await writes(),0);
  await page.locator('#title').click();
  await tool('highlight');
  await notice('请先在文章正文中选中文字');
  assert.equal(await writes(),0);
  console.log('PASS 无样式、无正文选区不写回');
};
