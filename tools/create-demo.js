'use strict';

// Builds a local HTML sandbox using the actual extension UI. No account,
// requests or extension permissions are involved. Only UI preferences persist.
const fs = require('node:fs');
const path = require('node:path');
const pub = require('../Erban-source-editor/lib/publishing.js');
const utils = require('../Erban-source-editor/lib/editor-utils.js');
const dir = path.resolve(__dirname, '../Erban-source-editor');
const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
const [input, destination] = process.argv.slice(2);
if (!input || !destination) throw new Error('请提供模板文件和输出目录');
const model = pub.parseTemplate(fs.readFileSync(input, 'utf8'));
const sample = utils.formatSourceHTML(model.html);
const audit = process.argv.includes('--audit');
const compose = process.argv.includes('--compose');
// This deliberately imperfect sample is separate from any real draft.
const chart = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="112" viewBox="0 0 300 112">' +
  '<rect width="300" height="112" fill="#e8f5f2" rx="8"/><path d="M12 56h276M150 8v96" stroke="#9dc5bb"/>' +
  '<path d="M12 56Q46 -15 81 56T150 56T219 56T288 56" fill="none" stroke="#008b74" stroke-width="3"/>' +
  '<path d="M12 56Q46 127 81 56T150 56T219 56T288 56" fill="none" stroke="#6d86aa" stroke-width="2"/></svg>';
const parts = require('../Erban-source-editor/lib/compose.js');
if (compose) require('../Erban-source-editor/vendor/tex-svg.js');
const example = compose ? [
  '<p style="font-size:21px;margin:0 0 22px"><strong>质量与能量之间的联系</strong></p>',
  '<p>静止能量可以写成 E=mc^2，其中 c 是<strong style="color:#087665"><span leaf="">真空中的光速</span></strong>。</p>',
  '<p>当物体有动量时，能量与动量的关系为</p>',
  parts.math('E^2 = (pc)^2 + (mc^2)^2',{mode:'display',size:22,box:true}).html,
  '<p>选中 x2 或 H2O 里的 2，点上标或下标，再点「还原」。</p>',
  '<p><span leaf="">1</span></p>',
  parts.references(['A. Einstein. Annalen der Physik, 1905.','R. P. Feynman, R. B. Leighton, M. Sands. The Feynman Lectures on Physics, Vol. I.', 'E. F. Taylor, J. A. Wheeler. Spacetime Physics. W. H. Freeman, 1992.', 'A. P. French. Special Relativity. W. W. Norton, 1968.'].join('\n'),{height:120}).html
].join('') : audit ? [
  '<section style="font-size:16px;line-height:1.75;text-align:justify">',
  '<p style="text-align:center"><strong>两列波相遇时</strong></p><p><br></p>',
  '<p style="text-indent:2em;line-height:1.5;margin-bottom:12px">把两列波画在同一张图上，可以看到波峰和波谷的位置正好相反。</p>',
  '<p>在同一时刻，两列波的位移大小相等、方向相反。<span style="font-size:15px">叠加后，位移会怎样变化？</span></p><p><br></p>',
  '<p style="text-align:center"><img alt="两列相位相反的波" src="data:image/svg+xml;base64,' + Buffer.from(chart).toString('base64') + '"></p>',
  '<p style="text-align:center;color:#888;font-size:14px">图 1：两列振幅相同、相位相反的波在同一时刻的位移</p>',
  '<p><br></p><p><br></p><p>两列波的位移相互抵消，合位移为零。</p></section>'
].join('') : '<p><strong>示例正文</strong></p><p>在这里预览你刚刚生成的文章结尾。</p>';
const manifest = JSON.parse(read('manifest.json'));
const css = manifest.content_scripts[1].css.map(read).join('\n');
const scripts = manifest.content_scripts.flatMap(script => script.js).map(name => {
  // The standalone page is not routed through the platform's appmsg_edit URL.
  return read(name).replace(/\/appmsg_edit\/\.test\((?:window\.)?location\.href\)/g,'true')
    .replace(/<\/script/gi, '<\\/script');
}).join('\n');
const html = [
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">',
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
  '<meta name="viewport" content="width=device-width,initial-scale=1">',
  '<title>贰伴 · 离线体验</title><style>',
  css,
  'body{margin:0;background:#eef2f4;color:#25323b;font:15px/1.7 system-ui,"Microsoft YaHei",sans-serif}',
  'main{max-width:820px;margin:5vh auto;background:white;border:1px solid #dce2e9;border-radius:12px;overflow:hidden}',
  'main>header{padding:24px 30px}h1{margin:0;font-size:20px}header p{margin:6px 0;font-size:13px;color:#516371}',
  '#demo-body{max-width:440px!important;margin:24px auto!important;padding:0 16px 42px!important}',
  compose ? 'main{max-width:980px}#demo-body{max-width:580px!important;outline:0;padding:18px 18px 42px!important}#js_toolbar_0{border-top:1px solid #e2e8e8;text-align:center;padding:9px;color:#5b6978;font-size:13px;word-spacing:18px}#js_toolbar_0 button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}#js_toolbar_0 button:hover{color:#008166}' : '',
  '.wx-source-preview-content img[data-offline]{display:none!important}',
  '.wx-source-preview-content :is(p,span):has(>img[data-offline])::after{content:"外部图片 · 离线预览已隐藏";display:block;background:#edf3f4;color:#526472;font:12px/58px system-ui}',
  '.wx-source-header .eb-brand::after{content:"离线";background:var(--eb-soft);color:var(--eb-dim);font:11px/20px system-ui;letter-spacing:0;border-radius:5px;padding:0 5px}',
  '</style></head><body><main><header><h1>贰伴 · 离线体验</h1>',
  '<p>修改只保存在本页，刷新即可还原。体验页不会连接公众号。</p>',
  compose ? '<p>选中「真空中的光速」，点荧光笔旁的箭头选色，或输入色值后点「应用」。试试「移除高亮」，看看加粗和字色是否保留。</p>' :
  audit ? '<p>点击「源码编辑 → 排版体检 → 转载规范」，勾选一段或几项问题，对比「原稿」和「修复后」。清空勾选可试用「一键修复全部」。</p>' :
    '<p>点击「结尾模板」试用转载和原创，或在「源码编辑」中打开实时预览、体检、历史版本与导出。</p>',
  compose ? '</header><div id="js_toolbar_0"><button data-cmd="undo">撤销</button> <button data-cmd="redo">重做</button> <button data-cmd="bold">加粗</button> <button data-cmd="italic">斜体</button> <button data-cmd="underline">下划线</button> <button data-cmd="justifyCenter">居中</button></div><div id="demo-body" class="ProseMirror wx-source-preview-content" contenteditable="true"></div><div id="edui1"></div></main>' :
  '</header><div id="edui1"></div><div id="demo-body" class="wx-source-preview-content"></div></main>',
  '<script>(function(chrome){',
  'const local = {"erban.templates":[{name:"月度 Top10 样例",html:' + JSON.stringify(sample).replace(/</g,'\\u003c') + '}]};',
  'try{for(const k of ["erban.theme","erban.highlighter"])local[k]=localStorage.getItem(k);local["erban.layout"]=JSON.parse(localStorage.getItem("erban.layout"))}catch{}',
  'chrome.storage = {local:{get:async key=>({[key]:local[key]}),set:async updates=>{Object.assign(local,updates);',
  'try{for(const k of ["erban.theme","erban.highlighter"])if(updates[k])localStorage.setItem(k,updates[k]);if(updates["erban.layout"])localStorage.setItem("erban.layout",JSON.stringify(updates["erban.layout"]))}catch{}}}};',
  'chrome.runtime = {onMessage:{addListener(){}},getURL:()=>"data:image/png;base64,' + fs.readFileSync(path.join(dir,'icons/icon64.png')).toString('base64') + '"};',
  'let article = ' + JSON.stringify(example).replace(/</g,'\\u003c') + ';',
  'function paint(){document.getElementById("demo-body").innerHTML=window.ErbanEditorUtils.preparePreviewHTML(article)}',
  'document.getElementById("demo-body").onclick=event=>event.preventDefault();',
  'window.__MP_Editor_JSAPI__={invoke(m){if(m.apiName==="mp_editor_get_content")return m.sucCb({content:article}); article=m.apiParam.content;paint();m.sucCb({success:true})}};',
  scripts,
  'const tools = window.ErbanEditorUtils, prepare = tools.preparePreviewHTML;',
  'tools.preparePreviewHTML = function(input){',
  '  const tpl=document.createElement("template");tpl.innerHTML=prepare(input);',
  '  for(const el of tpl.content.querySelectorAll("[style]")){',
  '    for(const prop of Array.from(el.style))if(/url\\(/i.test(el.style.getPropertyValue(prop)))el.style.removeProperty(prop);',
  '  }',
  '  for(const img of tpl.content.querySelectorAll("img")){',
  '    img.removeAttribute("srcset");',
  '    if(!/^data:image/.test(img.getAttribute("src")||"")){img.removeAttribute("src");img.dataset.offline="true";}',
  '  }',
  '  return tpl.innerHTML;',
  '};',
  'paint();',
  compose ? 'document.getElementById("demo-body").oninput=e=>{article=e.currentTarget.innerHTML};'+
    'document.querySelectorAll("[data-cmd]").forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>document.execCommand(b.dataset.cmd)})' :
  audit ? 'document.querySelector(".wx-edit-source-btn").click();' +
    'const ready=new MutationObserver(()=>{if(!document.getElementById("wsrc-check").disabled){ready.disconnect();' +
    'document.getElementById("wsrc-check").click();document.getElementById("eb-rules").click()}});' +
    'ready.observe(document.getElementById("wsrc-check"),{attributes:true,attributeFilter:["disabled"]});' :
    'document.querySelector(".wx-template-btn").click();',
  '})({});</script>',
  '<script type="text/plain" id="mathjax-license">'+read('vendor/LICENSE-MathJax.txt')+'</script></body></html>'
].join('\n');
fs.writeFileSync(path.join(destination, '贰伴-' + manifest.version + (compose ? '-公式与文献体验.html' : audit ? '-转载体检体验.html' : '-离线体验.html')), html);
fs.writeFileSync(path.join(destination, '月度Top10-转载模板.html'), sample);
