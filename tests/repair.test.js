'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const repair = require('../Erban-source-editor/lib/repair.js');

const row = (html, fragment, repairs, props = {}) => {
  const start = html.indexOf(fragment);
  return {role:'body',start,end:start+fragment.length,repairs,...props};
};
const footer = '<p>编辑：甲</p><section>近期热门文章Top10</section><p><a href="https://example.org">1. 一</a></p>';
const meta = '<p style="display:none"><mp-style-type data-value="10000"></mp-style-type></p>';

test('one selected rule keeps all unrelated source bytes, attributes and declarations', () => {
  const first = '<p style="margin:4px 8px">甲</p>';
  const second = '<p style="text-align:right"><span title="style=\'test\'" style=\'font-size:12px!important;color:red\'>乙&amp;丙</span></p>';
  const html = first+second+footer+meta;
  const size = {kind:'size',targets:[html.indexOf('<span')]};
  const rows = [row(html,first,[{kind:'before',targets:[0]}]),
    row(html,second,[size,{kind:'align',targets:[first.length]}],{lines:1})];
  const plan = repair.plan(html,rows);
  assert.equal(plan.length,3);
  const result = repair.apply(html,[plan[1]]);
  assert.equal(result.html,html.replace('12px','16px'));
  assert.equal(result.translate(first.length),first.length);
  assert.equal(repair.apply(html,[]).html,html);
});

test('batch merges style changes on one tag and preserves original horizontal margins', () => {
  const html = '<p style="margin:4px 8px!important;line-height:2;letter-spacing:1px">正文</p>';
  const repairs = ['before','after','line','indent','align'].map(kind=>({kind,targets:[0]}));
  const {html:out} = repair.apply(html,repair.plan(html,[row(html,html,repairs)]));
  assert.match(out,/margin:4px 8px!important/);
  assert.match(out,/margin-top:0!important/);
  assert.match(out,/margin-bottom:0!important/);
  assert.match(out,/line-height:1.75/);
  assert.match(out,/letter-spacing:1px/);
  assert.match(out,/text-indent:0/);
  assert.match(out,/text-align:justify/);
  assert.equal(out.match(/style=/g).length,1);
});

test('missing and extra standalone blank paragraphs map later offsets without touching the footer', () => {
  const a = '<p>甲</p>', b = '<p>乙</p>', c = '<p>丙</p>';
  const blank = '<p style="margin:0"><span leaf=""><br></span></p>';
  const html = [a,b,blank,'<section>&nbsp;</section>',c,footer,meta].join('\n');
  const rows = [row(html,a,[]),row(html,b,[{kind:'gap',count:0}]),row(html,c,[{kind:'gap',count:2}])];
  const fixes = repair.plan(html,rows);
  assert.equal(fixes.length,2);
  const result = repair.apply(html,fixes);
  assert.match(result.html,/<p>甲<\/p>\s*<p[^>]*>.*<br>.*<\/p>\s*<p>乙<\/p>/);
  assert.ok(result.html.endsWith([b,blank,c,footer,meta].join('\n')));
  for (const r of rows) assert.equal(result.translate(r.start),result.html.indexOf(html.slice(r.start,r.end)));
});

test('uncertain, skipped, out of scope and protected areas never enter the repair list', () => {
  for (const area of ['<pre>','<section style="display:flex">','<blockquote>','<section style="display:none">','<div style="overflow-x:auto">']) {
    const p = '<p>甲</p>';
    const html = area+p+'</'+area.match(/\w+/)[0]+'>';
    assert.deepEqual(repair.plan(html,[row(html,p,[{kind:'size',targets:[area.length]}])]),[]);
  }
  const p = '<p>甲</p>', q = '<p>乙</p>';
  const html = p+q+footer+meta;
  for (const props of [{uncertain:true},{role:'skip'}]) {
    const rows = [row(html,p,[{kind:'size',targets:[0]}],props),
      row(html,q,[{kind:'gap',count:0},{kind:'size',targets:[0]}]),
      row(html,'<p>编辑：甲</p>',[{kind:'align',targets:[p.length+q.length]}])];
    assert.deepEqual(repair.plan(html,rows),[]);
  }
  assert.deepEqual(repair.plan('<section>'+html,[]),[]);
});

test('spacers with attributes, metadata, mixed breaks or layout boundaries remain manual', () => {
  const a = '<p>甲</p>', b = '<p>乙</p>';
  for (const gap of [meta,'<p data-id="key"><br></p>','<p style="padding:8px"><br></p>','<p><br><br></p>','<p><a href="#"> </a></p>']) {
    const html = a+'<p><br></p>'+gap+b;
    assert.deepEqual(repair.plan(html,[row(html,a,[]),row(html,b,[{kind:'gap',count:2}])]),[]);
  }
});

test('standalone self-closing images keep media attributes and the closing slash', () => {
  const img = '<img data-src="https://example.org/image" data-w="248" />';
  const [fix] = repair.plan(img,[row(img,img,[{kind:'imageBlock',targets:[0]}],{role:'image'})]);
  const out = repair.apply(img,[fix]).html;
  assert.ok(out.endsWith('/>'));
  assert.ok(out.includes('data-w="248"'));
  assert.match(out,/margin-left:auto/);
  assert.match(out,/margin-right:auto/);
});

test('an actual separating line can carry its own extra margin, selectable apart from the text', () => {
  const a = '<p>甲</p>', b = '<p style="margin-bottom:24px">乙</p>';
  const gap = '<section style="margin-left:8px;margin-right:8px;margin-bottom:24px"><span leaf=""><br></span></section>';
  const html = a+gap+b;
  const rows = [row(html,a,[]),row(html,b,[{kind:'blankAfter',targets:[a.length],count:1},
    {kind:'after',targets:[a.length+gap.length]}])];
  const fixes = repair.plan(html,rows);
  assert.equal(fixes.length,2);
  assert.notEqual(fixes[0].id,fixes[1].id);
  assert.ok(fixes.every(f=>f.kind==='after'));
  assert.equal(repair.apply(html,[fixes[0]]).html,a+gap.replace('24px','0')+b);
  assert.equal(repair.apply(html,[fixes[1]]).html,a+gap+b.replace('24px','0'));
});

