'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const u = require('../Erban-source-editor/lib/editor-utils.js');
require('../Erban-source-editor/vendor/tex-svg.js');
const parts = require('../Erban-source-editor/lib/compose.js');
const insert = require('../Erban-source-editor/lib/insert.js');
const tail = '<p>编辑：甲</p><section>近期热门文章Top10</section><p><a href="https://example.org">1. 一</a></p><p style="display:none"><mp-style-type data-value="10000"></mp-style-type></p>';

test('Markdown math and TeX delimiters, escaped dollars and pure expressions',()=>{
  const input = '定价 \\$5，$x^2$、\\(y\\)\n$$\\int_0^1 t\\,dt$$\n\\[\\sqrt{a}\\]';
  const result = parts.math(input,{mode:'auto'});
  assert.equal(result.inline,2);
  assert.equal(result.display,2);
  assert.ok(result.html.includes('定价 $5'));
  assert.ok(u.articleTree(result.html));
  assert.equal(parts.math('E=mc^2',{mode:'inline'}).block,false);
  assert.equal(parts.math('E=mc^2',{mode:'display'}).display,1);
  assert.throws(()=>parts.math('缺少闭合 $x'));
  assert.throws(()=>parts.math('$$ $$'));
});
test('typeset offline paths, no scripts, network references or external fonts',()=>{
  const formula = '\\frac{\\sqrt{x}}{y}+\\sum_{n=1}^N n';
  const result = parts.math(formula,{mode:'display',size:24,leading:2,top:9,bottom:18,color:'#ff0011',bold:true,font:'sans'});
  assert.match(result.html,/<svg /);
  assert.match(result.html,/<path /);
  assert.match(result.html,/font-size:24px/);
  assert.match(result.html,/line-height:2/);
  assert.match(result.html,/margin:9px 0 18px/);
  assert.match(result.html,/#ff0011/);
  assert.doesNotMatch(result.html,/<script|href=|<use|<image|<foreignObject|onload=|url\(/i);
  assert.equal(u.prepareArticleHTML(u.formatSourceHTML(result.html)),result.html);
  for (const bad of ['\\href{javascript:test}{a}','\\require{html}','\\badname{}','x_{','\\def\\a{a}']) {
    assert.throws(()=>parts.math(bad),bad);
  }
  assert.ok(parts.math('\\begin{aligned}a&=b\\\\c&=d\\end{aligned}').html.includes('<svg'));
  assert.doesNotMatch(parts.math('例 <img src=x> $x$').html,/<img/);
});
test('references keep ordered entries, join continuations, escape text and format links',()=>{
  const input = '[1] 甲 <script>alert(1)</script>\n  续行 https://example.org/1?a=2&b=3\n[2] 乙 [附录](https://example.org/doc)\n[3] 丙 doi:10.1000/test';
  for (const theme of ['jade','paper','indigo','amber']) {
    const {html,count} = parts.references(input,{theme,title:'<引用>',height:160,number:'plain',color:'#010203'});
    assert.equal(count,3);
    assert.match(html,/max-height:160px/);
    assert.match(html,/overflow-y:auto/);
    assert.match(html,/&lt;引用&gt;/);
    assert.match(html,/#010203/);
    assert.match(html,/href="https:\/\/example.org\/doc"/);
    assert.match(html,/href="https:\/\/doi.org\/10.1000\/test"/);
    assert.doesNotMatch(html,/<script|javascript:/);
    assert.ok(u.articleTree(html));
  }
  assert.equal(parts.references('A\nB\nC').count,3);
  assert.doesNotMatch(parts.references('文字 [点击](javascript:alert)').html,/href=/);
  assert.throws(()=>parts.references(' '));
});
test('inline replacement is confined to text, blocks target paragraph boundary, end stays before Top10',()=>{
  const p='<p><span leaf="">公式 X 在这里</span></p>';
  const src=p+tail, start=src.indexOf('X');
  const anchor=insert.anchor(src,start,start+1);
  assert.equal(anchor.text,'X');
  assert.equal(insert.put(src,anchor,'replace',{html:'<sup>2</sup>',block:false}).html,src.replace('X','<sup>2</sup>'));
  const block={html:'<section>参考</section>',block:true};
  for(const position of ['after','end']) assert.equal(insert.put(src,anchor,position,block).html,p+block.html+tail);
  assert.equal(insert.put(src,anchor,'replace',block).html,p.replace('X','</span></p>'+block.html+'<p><span leaf="">')+tail);
  assert.throws(()=>insert.put(src,insert.anchor(src,4,4),'cursor',{html:'x'}));
  assert.throws(()=>insert.put(src,anchor,'replace',{html:'<p>'}));
  assert.throws(()=>insert.put('<p>标签不全',null,'end',block));
  const empty='<p><br></p>';
  assert.equal(insert.put(empty+tail,insert.anchor(empty+tail,3,3),'after',block).html,block.html+tail);
});
test('metadata, formatted source and a split character stay safe',()=>{
  const src='<p>你好&amp;😊</p>\n<p style="display:none"><mp-style-type data-value="3"></mp-style-type></p>';
  assert.equal(insert.anchor(src,src.indexOf('amp;'),src.indexOf('amp;')).inline,false);
  assert.equal(insert.anchor(src,src.indexOf('😊')+1,src.indexOf('😊')+1).inline,false);
  const out=insert.put(src,null,'end',{html:'<span>x</span>',block:false});
  assert.ok(out.html.startsWith('<p>你好&amp;😊</p><p><span>x</span></p>'));
  assert.equal(out.html.slice(out.start,out.end),'<p><span>x</span></p>');
});

test('fenced blocks and ordinary text round-trip, and output filtering is detectable',()=>{
  const eq=parts.math('示例\n\x60\x60\x60math\nx^2\n\x60\x60\x60');
  assert.equal(eq.display,1);
  const expected=eq.html+parts.references('1. x\n2. y').html;
  assert.equal(parts.lostFormatting(expected,expected),'');
  assert.match(parts.lostFormatting(expected,expected.replaceAll('<path ','<foo ')),/公式/);
  assert.match(parts.lostFormatting(expected,expected.replace('overflow-y:auto','')),/滚动/);
});

test('repeated text must have an unambiguous source match, empty paragraphs use verified order',()=>{
  const src='<p>重复</p><p><br></p><p>重复</p>';
  const text={texts:['重复','重复'],index:1,offset:1,length:0,text:''};
  assert.equal(insert.locate(src,text).start,src.lastIndexOf('重复')+1);
  assert.equal(insert.locate(src,{...text,texts:['重复'],index:0}),null);
  assert.equal(insert.locate(src,{empty:1,paragraphs:['重复','','重复']}).block.start,src.indexOf('<p><br>'));
  assert.equal(insert.locate(src,{empty:1,paragraphs:['不同','','重复']}),null);
});

test('script fallback preserves escaped source, never wraps adjacent markup',()=>{
  const src='<p>H2O &amp; Na</p>';
  const a=insert.anchor(src,4,5);
  const out=insert.scriptMark(src,a,'subscript');
  assert.match(out.html,/H<sub [^>]+>2<\/sub>O &amp; Na/);
  assert.throws(()=>insert.scriptMark(src,insert.anchor(src,2,9),'superscript'));
});
