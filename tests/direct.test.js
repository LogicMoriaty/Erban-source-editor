'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const insert = require('../Erban-source-editor/lib/insert.js');
const u = require('../Erban-source-editor/lib/editor-utils.js');
const block = {block:true,html:'<section data-eb-kind="references">列表</section>'};
const meta = '<p style="display:none"><mp-style-type data-value="10000"></mp-style-type></p>';

test('portable script glyphs round-trip and never partially convert an unsupported expression',()=>{
  const plain='0123456789+-=()';
  const sub='₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎',sup='⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾';
  assert.equal(insert.scriptText(plain,'subscript'),sub);
  assert.equal(insert.scriptText(sub,'superscript'),sup);
  assert.equal(insert.scriptText(sup,'subscript'),sub);
  assert.equal(insert.scriptText(sup,'baseline'),plain);
  assert.equal(insert.scriptText('H₂O + x²','baseline'),'H2O + x2');
  assert.equal(insert.scriptText('H2O','subscript'),null);
  assert.equal(insert.scriptText('中文','superscript'),null);
  assert.equal(insert.scriptText('2','baseline'),null);
});

test('plain-text fallback changes only the selected digits and keeps formatting intact',()=>{
  const src='<p>12<span leaf="">12</span><b>34</b>12</p>'+meta;
  const selection={texts:['12','12','34','12'],index:1,offset:1,length:2,text:'23'};
  const at=insert.locate(src,selection);
  assert.equal(insert.scriptReplace(src,at,'subscript').html,
    '<p>12<span leaf="">1₂</span><b>₃4</b>12</p>'+meta);
  assert.throws(()=>insert.scriptReplace(src,null,'superscript'));
  const html='<p>&lt;₂&amp;</p>';
  assert.equal(insert.scriptReplace(html,insert.anchor(html,7,8),'baseline').html,'<p>&lt;2&amp;</p>');
});

test('a component boundary stays adjacent even with no neighboring text',()=>{
  const src='<p>开头</p>'+block.html;
  const a=insert.locate(src,{boundary:{path:[],slot:2,dom:src}});
  assert.equal(insert.put(src,a,'cursor',block).html,src+block.html);
  const empty=insert.locate('',{boundary:{path:[],slot:0,dom:''}});
  assert.equal(insert.put('',empty,'cursor',{html:'x',block:false}).html,'<p>x</p>');
  assert.equal(insert.locate(src,{boundary:{path:[1],slot:0,dom:src}}),null);
});

test('block at caret splits a styled paragraph, keeps both sides and metadata byte for byte',()=>{
  const open='<p style="margin:0"><strong><span leaf="">',close='</span></strong></p>';
  const html='<section>'+open+'甲乙'+close+'</section>'+meta;
  const a=insert.anchor(html,html.indexOf('乙'));
  const result=insert.put(html,a,'cursor',block);
  assert.equal(result.html,'<section>'+open+'甲'+close+block.html+open+'乙'+close+'</section>'+meta);
  assert.equal(result.html.slice(result.start,result.end),block.html);
  assert.ok(u.articleTree(result.html));
});
test('block boundaries avoid empty halves, never clone an id or split a link',()=>{
  const html='<p><span>甲乙</span></p>'+meta;
  assert.equal(insert.put(html,insert.anchor(html,9),'cursor',block).html,block.html+html);
  assert.equal(insert.put(html,insert.anchor(html,11),'cursor',block).html,html.replace(meta,block.html+meta));
  for(const unsafe of ['<p id="abc">甲乙</p>','<p><a href="#">甲乙</a></p>']) {
    assert.throws(()=>insert.put(unsafe,insert.anchor(unsafe,unsafe.indexOf('乙')),'cursor',block));
  }
});
test('empty paragraph is filled, selected expression becomes a display equation without copies',()=>{
  const html='<p>前</p><p><span leaf=""><br></span></p><p>后</p>';
  const a=insert.anchor(html,html.indexOf('<span'));
  assert.equal(insert.put(html,a,'cursor',block).html,'<p>前</p>'+block.html+'<p>后</p>');
  const expr='<p>前x^2后</p>';
  assert.equal(insert.put(expr,insert.anchor(expr,4,7),'replace',block).html,'<p>前</p>'+block.html+'<p>后</p>');
});
test('map a caret when source and editor split the same line into different inline spans',()=>{
  const src='<p>第<span>一段</span></p><p>第二段</p>';
  const a=insert.locate(src,{texts:['第一段','第二段'],index:0,offset:2,length:0,text:''});
  assert.equal(a.start,src.indexOf('段'));
});
test('a script fallback preserves formatting and handles selections split across leaves',()=>{
  const src='<p>原<span>12</span><strong>34</strong>文</p>';
  const sel={texts:['原','12','34','文'],index:1,offset:1,endIndex:2,endOffset:1,text:'23',length:2};
  const a=insert.locate(src,sel);
  const out=insert.scriptMark(src,a,'subscript').html;
  assert.match(out,/1<sub [^>]+>2<\/sub><\/span><strong><sub [^>]+>3<\/sub>4/);
  assert.equal(insert.locate(src,{...sel,text:'22'}),null);
});
