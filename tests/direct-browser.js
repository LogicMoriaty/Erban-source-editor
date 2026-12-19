'use strict';
const assert=require('node:assert/strict');
module.exports=async function directBrowser(page,{editor,tool,select,click,closed}) {
  const set=html=>editor.evaluate((el,html)=>{el.innerHTML=html; el.dispatchEvent(new Event('input'));},html);
  const submit=async()=>{await click('#eb-confirm:enabled'); await closed();};
  const writes=()=>page.evaluate(()=>window.writes);
  const ref=editor.locator('[data-eb-kind="references"]');
  const math=editor.locator('[data-eb-kind="math"]');
  await ref.locator('strong').dblclick();
  assert.equal(await page.inputValue('#ec-height'),'120');
  assert.match(await page.inputValue('#ec-list'),/https:\/\/example.org\/ref\/11/);
  assert.equal(await page.isVisible('#ec-position'),false);
  assert.equal(await page.getAttribute('[data-paper=indigo]','aria-pressed'),'true');
  await page.fill('#ec-title','延伸阅读');
  await submit();
  assert.equal(await ref.count(),1);
  assert.equal(await ref.locator('a').count(),12);
  assert.equal(await ref.locator('strong').innerText(),'延伸阅读');
  await math.last().locator('svg').dblclick();
  assert.equal(await page.inputValue('#ec-m-font'),'sans');
  assert.equal(await page.inputValue('#ec-m-size'),'23');
  assert.equal(await page.isChecked('#ec-m-bold'),true);
  assert.equal(await page.inputValue('#ec-m-top'),'17');
  await click('#eb-back');
  await closed();
  console.log('PASS 重新打开样式、文献标题原位修改、保留 12 条链接、取消公式编辑');

  await set('<p>甲乙</p><p>丙</p>');
  await select(0,1,1);
  await tool('math');
  await click('[data-mode-math=inline]');
  await page.fill('#ec-formula','x');
  assert.equal(await page.inputValue('#ec-position'),'cursor');
  await submit();
  assert.equal(await editor.locator('p').first().innerText(),'甲乙');
  assert.equal(await math.evaluate(n=>n.previousSibling.data+n.nextSibling.data),'甲乙');
  await tool('refs');
  await page.locator('#ec-list').waitFor();
  assert.equal(await page.inputValue('#ec-position'),'cursor');
  await page.fill('#ec-list','相邻文献');
  await submit();
  assert.equal(await ref.evaluate(n=>n.previousElementSibling.textContent+n.nextElementSibling.textContent),'甲乙');
  // Legacy components without ids can be duplicated by copying an article.
  const old=await math.evaluate(n=>{n.removeAttribute('data-eb-id');n.removeAttribute('data-eb-font');return n.outerHTML;});
  await set('<p>甲'+old+'乙'+old+'丙</p>');
  await math.last().locator('svg').dblclick();
  await page.locator('#ec-formula').waitFor();
  assert.equal(await page.inputValue('#ec-formula'),'x');
  await page.fill('#ec-formula','y^2');
  await click('[data-mode-math=display]');
  await submit();
  assert.equal(await math.count(),2);
  assert.equal(await math.first().locator('svg').getAttribute('aria-label'),'x');
  assert.equal(await math.last().locator('svg').getAttribute('aria-label'),'y^2');
  assert.equal(await editor.locator(':scope > section').count(),1);
  assert.equal(await editor.locator('p').last().innerText(),'丙');
  await editor.evaluate(el=>{
    for (const n of el.querySelectorAll('[data-eb-kind]')) {
      for (const attr of Array.from(n.attributes)) if (attr.name.startsWith('data-eb-')) n.removeAttribute(attr.name);
    }
    el.dispatchEvent(new Event('input'));
  });
  await editor.locator('svg').last().dblclick();
  await page.locator('#ec-formula').waitFor();
  assert.equal(await page.inputValue('#ec-formula'),'y^2');
  await click('#eb-dismiss');
  await closed();
  console.log('PASS 段中行内直插、旧版相同公式双击只改第二个、行内切换行间');

  await set('<p><strong>前后</strong></p>');
  await select(0,1,1);
  await tool('refs');
  await page.fill('#ec-list','[1] 甲 doi:10.1000/xyz\n[2] [原文](https://example.org/q?a=1&b=2)');
  await click('[data-paper=amber]');
  await page.fill('#ec-height','160');
  await submit();
  assert.deepEqual(await editor.locator('p strong').allTextContents(),['前','后']);
  assert.equal(await ref.locator('a').count(),2);
  await ref.evaluate(n=>{
    for (const attr of Array.from(n.attributes)) if (attr.name.startsWith('data-eb-')) n.removeAttribute(attr.name);
    n.closest('[contenteditable]').dispatchEvent(new Event('input'));
  });
  await editor.locator('section strong').dblclick();
  await page.locator('#ec-list').waitFor();
  assert.match(await page.inputValue('#ec-list'),/doi:10\.1000\/xyz/);
  assert.match(await page.inputValue('#ec-list'),/原文\]\(https:\/\/example.org\/q\?a=1&b=2\)/);
  const count=await writes();
  await page.evaluate(()=>{window.article+='<p>微信已换稿</p>';});
  await click('#eb-confirm');
  await page.locator('#eb-message.eb-error').filter({hasText:'正文已变动'}).waitFor();
  assert.equal(await writes(),count);
  await click('#eb-back');
  await closed();
  console.log('PASS 段中插入文献、保留 DOI 与链接、换稿后拒绝覆盖');

  // Regression from the live editor. It can undo format commands and return
  // success from SET even though the next GET returns the original article.
  const footer='<p>这里复制正文1</p><p>编辑：甲</p><section>近期热门文章Top10</section>'+
    '<p><a href="https://example.org">1. 热门文章</a></p><p style="display:none"><mp-style-type data-value="10000"></mp-style-type></p>';
  await set('<p><span leaf="">1</span></p>'+footer);
  await editor.evaluate(el=>{
    window.originalInvoke=window.__MP_Editor_JSAPI__.invoke;
    window.__MP_Editor_JSAPI__.invoke=msg=>{
      if (msg.apiName==='mp_editor_get_content') return msg.sucCb({content:window.article});
      window.writes++;
      el.innerHTML=window.article;
      msg.sucCb({success:true});
    };
    el.oninput=()=>{
      if (el.querySelector('sup,sub')) el.innerHTML=window.article;
      else window.article=el.innerHTML;
    };
  });
  const initial=await page.evaluate(()=>window.article);
  console.log('TEST 过滤富文本并忽略 HTML 写回');
  const writesBefore=await writes();
  await select(0,0,1);
  await tool('sub');
  await page.waitForTimeout(600);
  const report=await page.evaluate(()=>({article:window.article,error:document.querySelector('.wx-source-toast.error')?.textContent}));
  assert.equal(report.error,undefined);
  assert.equal(report.article,initial.replace('>1<','>₁<'));
  assert.equal(await editor.locator('p').first().innerText(),'₁');
  await tool('sup');
  assert.equal(await editor.locator('p').first().innerText(),'¹');
  await tool('baseline');
  assert.equal(await page.evaluate(()=>window.article),initial);
  assert.equal(await writes(),writesBefore);
  console.log('PASS 禁用 HTML 写回并过滤上下标时，单独的 1 原位变为 ₁、¹ 和 1，保留同文模板');
  await editor.evaluate(el=>{
    el.oninput=()=>{};
  });
  await select(0,0,1);
  await tool('sub');
  assert.equal(await editor.locator('p').first().innerText(),'₁');
  await page.locator('.wx-source-toast').filter({hasText:'仍是原字符'}).waitFor();
  assert.equal(await writes(),writesBefore);
  assert.equal(await page.evaluate(()=>window.article),initial);
  console.log('PASS 界面变了但正文接口连续读到原字符时提示手动粘贴，不覆盖其他改动');
  await editor.evaluate(el=>{
    el.innerHTML=window.article;
    el.oninput=()=>{el.innerHTML=window.article;};
  });
  await select(0,0,1);
  await tool('sub');
  await page.locator('.wx-source-toast').filter({hasText:'原文未变'}).locator('.eb-copy-script').waitFor();
  assert.equal(await page.inputValue('.wx-source-toast input'),'₁');
  assert.equal(await page.evaluate(()=>window.article),initial);
  assert.equal(await writes(),writesBefore+1);
  await page.waitForTimeout(300);
  assert.equal(await writes(),writesBefore+1);
  console.log('PASS 普通输入和正文接口同时拒绝写入时提供可复制字符，不循环重试');
  await editor.evaluate(el=>{
    window.__MP_Editor_JSAPI__.invoke=window.originalInvoke;
  });
  await select(0,0,1);
  await tool('sub');
  await page.locator('.wx-source-toast.success').filter({hasText:'已设置下标'}).waitFor();
  assert.equal(await page.evaluate(()=>window.article),initial.replace('>1<','>₁<'));
  assert.equal(await writes(),writesBefore+2);
  console.log('PASS 普通输入被撤回后校验选区并仅写入一次下标字符');
  await editor.evaluate(el=>{
    el.oninput=()=>{window.article=el.innerHTML;};
  });

  await set('<p>数字<span leaf="">1</span></p>');
  await editor.evaluate(el=>{
    el.focus();
    const p=el.firstChild;
    getSelection().setBaseAndExtent(p,1,p,2);
    document.dispatchEvent(new Event('selectionchange'));
    document.addEventListener('pointerdown',()=>getSelection().collapse(p,0),{once:true,capture:true});
  });
  await tool('sub');
  assert.equal(await editor.locator('p').innerText(),'数字₁');
  console.log('PASS 整个 span 的选区在工具栏按下时收起，仍能正确下标');

  await set('<p>10<span>1</span></p><p>11</p>');
  await select(0,2,3);
  await editor.evaluate(el=>{
    document.addEventListener('pointerdown',()=>{el.innerHTML=window.article;},{once:true,capture:true});
  });
  await tool('sup');
  await editor.locator('p').first().filter({hasText:'10¹'}).waitFor();
  assert.equal(await editor.locator('p').last().innerText(),'11');
  await page.waitForTimeout(350);
  console.log('PASS 工具栏按下后正文重新渲染，仍能找回原数字');

  await set('<p>上标<span>12</span><strong>34</strong>后</p>');
  await editor.evaluate(el=>{
    el.focus();
    getSelection().setBaseAndExtent(el.querySelector('span').firstChild,1,el.querySelector('strong').firstChild,1);
  });
  await tool('sup');
  await editor.locator('p').filter({hasText:'上标1²³4后'}).waitFor();
  assert.deepEqual(await editor.locator('span,strong').allTextContents(),['1²','³4']);
  assert.equal(await page.isVisible('#wsrc-textarea'),false);
  await page.waitForTimeout(340);
  console.log('PASS 跨样式选区只替换数字，保留原有加粗范围');

  await set('<p>文字甲</p>');
  await select(0,2,3);
  await editor.evaluate(el=>{
    const before=el.innerHTML;
    el.addEventListener('input',()=>{el.innerHTML=window.article=before;},{once:true});
  });
  await tool('sup');
  assert.equal(await editor.locator('sup').innerText(),'甲');
  await page.waitForTimeout(350);
  console.log('PASS 无对应字符的文字仍可使用原有格式写入');

  await set('<p>正文</p>');
  await page.locator('#title').click();
  await tool('math');
  await page.fill('#ec-formula','x');
  await page.waitForTimeout(180);
  assert.equal(await page.inputValue('#ec-position'),'');
  assert.equal(await page.isDisabled('#eb-confirm'),true);
  await page.selectOption('#ec-position','end');
  await page.evaluate(()=>{window.filterDrawing=true;});
  await click('#eb-confirm');
  await page.locator('#eb-message.eb-error').filter({hasText:'过滤了公式'}).waitFor();
  assert.equal(await page.inputValue('#ec-formula'),'x');
  await page.evaluate(()=>{window.filterDrawing=false;});
  await click('#eb-back');
  await closed();
  console.log('PASS 无光标时禁止误插文末，微信过滤 SVG 时保留输入并提示');

  await editor.evaluate(el=>{
    const iframe=document.createElement('iframe');
    iframe.id='ueditor_0';
    el.after(iframe);
    const doc=iframe.contentDocument;
    doc.body.contentEditable='true';
    doc.body.innerHTML='<p>x2</p>';
    doc.body.focus();
    const text=doc.querySelector('p').firstChild;
    doc.getSelection().setBaseAndExtent(text,1,text,2);
  });
  await tool('sup');
  const iframe=page.frameLocator('#ueditor_0');
  assert.equal(await iframe.locator('p').innerText(),'x²');
  await page.locator('#ueditor_0').evaluate(el=>el.remove());
  console.log('PASS 同源 iframe 中的上标');
};
