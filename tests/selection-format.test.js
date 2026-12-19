'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const format=require('../Erban-source-editor/lib/selection-format.js');
const u=require('../Erban-source-editor/lib/editor-utils.js');

function pick(texts,index,offset,text) {
  return {texts,index,offset,text,length:text.length};
}
const select=(html,s,action)=>format.apply(html,s,action);
const meta='<p style="display:none"><mp-style-type data-value="10000"></mp-style-type></p>';

test('change old yellow to a custom highlight and remove just the background',()=>{
  const plain='<p><strong><span leaf="">重点</span></strong></p>'+meta;
  const s=pick(['重点'],0,0,'重点');
  const yellow=select(plain,s,'highlight');
  const custom=format.apply(yellow,s,'highlight','#a3c6F0');
  assert.equal(custom,yellow.replace('255, 239, 153','163, 198, 240'));
  assert.equal(format.apply(custom,s,'highlight','#a3c6f0'),custom);
  assert.equal(select(custom,s,'unhighlight'),plain);
  assert.equal(select(plain,s,'unhighlight'),plain);
});
test('recoloring part of a highlight preserves both neighbors and other inline styles',()=>{
  const old='<span style="background-color:#ffef99">';
  const text='<p>'+old+'甲乙丙</span></p>';
  const s=pick(['甲乙丙'],0,1,'乙');
  const changed=format.apply(text,s,'highlight','#87ffae');
  assert.equal(changed,'<p>'+old+'甲</span><span style="background-color: rgb(135, 255, 174);">乙</span>'+old+'丙</span></p>');
  assert.equal(select(changed,s,'unhighlight'),'<p>'+old+'甲</span>乙'+old+'丙</span></p>');
  const mixed='<p><b style="color:#345678;background-color:rgb(70,80,90);font-size:17px">乙</b></p>';
  assert.equal(select(mixed,pick(['乙'],0,0,'乙'),'unhighlight'),'<p><b style="color:#345678;font-size:17px">乙</b></p>');
});
test('untrusted color values cannot inject styles and recoloring never removes a gradient',()=>{
  const html='<p><span style="background:linear-gradient(red,blue);color:red">字</span></p>';
  const s=pick(['字'],0,0,'字');
  for (const c of ['red','#abc;display:none','#fffffz',null,'#aaaaaa" onmouseover="x']) {
    assert.throws(()=>format.apply(html,s,'highlight',c));
  }
  assert.equal(select(html,s,'unhighlight'),html);
  assert.equal(select(format.apply(html,s,'highlight','#AAbBcC'),s,'unhighlight'),html);
});

test('highlight only the selected occurrence and keep the WeChat leaf inside its style',()=>{
  const html='<p>重复</p><p><strong><span leaf="">重复</span></strong></p>'+meta;
  const s=pick(['重复','重复'],1,0,'重复');
  const out=select(html,s,'highlight');
  assert.ok(out.startsWith('<p>重复</p><p><strong><span style="background-color:'));
  assert.ok(out.endsWith('<span leaf="">重复</span></span></strong></p>'+meta));
  assert.equal(select(out,s,'highlight'),out);
});
test('clear a substring inside nested inline formatting with exact unselected styles',()=>{
  const open='<span style="color:red;font-weight:bold"><i>',close='</i></span>';
  const p='<p style="text-align:justify;line-height:1.75">';
  const html=p+open+'甲乙丙'+close+'</p>'+meta;
  const s=pick(['甲乙丙'],0,1,'乙');
  const clean=select(html,s,'clear');
  assert.equal(clean,p+open+'甲'+close+'乙'+open+'丙'+close+'</p>'+meta);
  assert.equal(select(clean,s,'clear'),clean);
});
test('keep non-typographic CSS, data attributes, images, links and paragraph breaks across multiple paragraphs',()=>{
  const img='<img data-src="https://example.org/i" data-w="45">';
  const a='<a href="https://example.org" data-linktype="2">';
  const html='<p><b>甲乙</b>'+img+'<br></p><p>'+a+'<em>链接</em></a>'+
    '<span data-k="v" style="color:red;letter-spacing:2px;padding:3px">丙</span>丁</p>'+meta;
  const out=select(html,pick(['甲乙','链接','丙','丁'],0,1,'乙链接丙'),'clear');
  assert.equal(out,'<p><b>甲</b>乙'+img+'<br></p><p>'+a+'链接</a><span data-k="v" style="padding:3px">丙</span>丁</p>'+meta);
  assert.ok(u.articleTree(out));
});
test('do not duplicate ids, style unsupported components, or act on stale text',()=>{
  assert.throws(()=>select('<p><strong id="n">甲乙</strong></p>',pick(['甲乙'],0,1,'乙'),'clear'));
  for (const html of ['<p>丙</p>','<p>甲</p><p>甲</p>', '<section data-eb-kind="references"><p>甲</p></section>',
    '<p><span contenteditable="false">甲</span></p>', '<p style="display:none">甲</p>','<p><b>甲</p>']) {
    assert.throws(()=>select(html,pick(['甲'],0,0,'甲'),'highlight'));
  }
});
test('clear leaves plain content, numeric script glyphs and link targets in place',()=>{
  const html='<p>H₂O</p><p>原文</p>';
  assert.equal(select(html,pick(['H₂O','原文'],0,0,'H₂O'),'clear'),html);
  assert.equal(select('<p><font size="4" color="red"><u><s>H₂O</s></u></font></p>',
    pick(['H₂O'],0,0,'H₂O'),'clear'),'<p>H₂O</p>');
});
test('no change to a physical formula, hidden data and Top10 region',()=>{
  const footer='<p>编辑：甲</p><section>近期热门文章Top10</section><p><a href="#">1. 标题</a></p>'+meta;
  const svg='<span data-eb-kind="math"><svg aria-label="x"><path d="M0 0"/></svg></span>';
  const html='<p>开头'+svg+'结尾</p>'+footer;
  assert.ok(select(html,pick(['开头','结尾','编辑：甲','近期热门文章Top10','1. 标题'],0,0,'开头结尾'),'highlight').includes(svg));
  assert.throws(()=>select(html,pick(['开头','结尾','编辑：甲','近期热门文章Top10','1. 标题'],2,0,'编辑：甲'),'clear'));
});
