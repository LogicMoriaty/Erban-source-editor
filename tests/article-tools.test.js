'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const {
  cleanArticleEnd, trimArticleEnd, preventTrailingLine, hasEndGuard, tightenArticleEnd, findMissingImages, formatSourceHTML, prepareArticleHTML
} = require('../Erban-source-editor/lib/editor-utils.js');

const marker = '<mp-style-type data-value="3">\n  </mp-style-type>';
const footer = '<p style="display: none;">\n  ' + marker + '\n</p>';
const article = '<p>开头</p><p><br></p><p style="color:red">正文 &amp; 末尾</p>';

function fixture(n) {
  return fs.readFileSync(path.join(__dirname, 'fixtures/example' + n + '.html'), 'utf8');
}

test('preserves the full hidden WeChat footer when there is nothing to remove', () => {
  const result = trimArticleEnd(article + '\n' + footer);
  assert.equal(result.html, article + '\n' + footer);
  assert.equal(result.removed, 0);
  assert.equal(trimArticleEnd(result.html).html, result.html);
});

test('removes only the trailing run on either side of metadata, including nested leaf breaks', () => {
  const source = '<section>' + article + '\n  <p data-pm-slice="0 0 []"><span leaf=""><br></span></p>\n</section>' +
    '<div>&nbsp;\u200b\ufeff&#160;</div><!-- a > b -->' + footer + '<p><br class="ProseMirror-trailingBreak"></p>';
  const result = trimArticleEnd(source);
  assert.equal(result.html, '<section>' + article + '\n</section><!-- a > b -->' + footer);
  assert.equal(result.removed, 3);
});

test('cleans trailing br, empty blocks and zero-width lines without touching internal breaks', () => {
  const text = '<p><span>甲<br>乙</span></p>';
  assert.equal(trimArticleEnd('<p><span>甲<br>乙<br/> <br></span></p>').html, text);
  for (const end of ['<p></p>', '<SECTION>　</SECTION>', '<br />', '<div><p><strong><span>&#x200B;&#8203;&nbsp;</span></strong></p></div>', '\u200b', '<p>&#xfeff;</p>']) {
    assert.equal(trimArticleEnd(text + end).html, text);
  }
});

test('leaves meaningful content, layout and literal text intact and fails closed on broken or empty documents', () => {
  for (const last of [
    '<p><img data-src=""></p>', '<section><mp-common-vote></mp-common-vote></section>',
    '<p><svg><path /></svg></p>', '<hr>', '<a id="jump"></a>', '<video></video>',
    '<pre><code>\n<br></code></pre>', '<section style="background-image:url(a)"><br></section>',
    '<section style="height:8px"></section>', '<span style="border-bottom:1px solid"></span>',
    '<section style="display:flex;width:200%;overflow-x:auto"><section><br></section></section>',
    '<p title="a > b">完&nbsp;</p>', '<p>文末<br>', '<section><p></section>', '<!-- broken <br>'
  ]) {
    const html = article + '<p><br></p>' + last;
    assert.equal(trimArticleEnd(html).html, html);
  }
  for (const empty of ['', '<p><br></p>', '<br>' + footer, footer]) {
    assert.equal(trimArticleEnd(empty).html, empty);
  }
});

test('keeps images, original inline styling, embedded components and internal blanks in both real articles', () => {
  for (const n of [1, 2]) {
    const html = fixture(n);
    assert.equal(trimArticleEnd(html).html === html, true);
    const padded = html.replace('<p style="display: none;">', '<p><span leaf=""><br></span></p><p style="display: none;">');
    assert.equal(trimArticleEnd(padded).html === html, true);
  }
});

test('prevents editor-added lines with one reversible zero-height paragraph before metadata', () => {
  const template = '<section><p><img data-src="image"></p></section>';
  const raw = template + '<p><br></p>\n' + footer;
  const result = preventTrailingLine(raw);
  assert.ok(result.html.startsWith(template + '<p '));
  assert.ok(result.html.endsWith('</p>\n' + footer));
  assert.match(result.html, /line-height:0/);
  assert.match(result.html, /height:0/);
  assert.match(result.html, /&#8203;/);
  assert.equal(preventTrailingLine(result.html).html, result.html);
  const normalized = result.html.replace('&#8203;', '\u200b').replace('line-height:0', 'line-height: 0px');
  assert.ok(hasEndGuard(normalized));
  assert.equal(preventTrailingLine(normalized).html, normalized);
  assert.equal(trimArticleEnd(result.html).html, template + '\n' + footer);
  assert.equal(preventTrailingLine(template + '\n' + footer).html, result.html);
  assert.equal(preventTrailingLine(footer).html, footer);
  assert.equal(preventTrailingLine('<section>未闭合').html, '<section>未闭合');
});

test('optional tightening changes only positive bottom space and the last image-only paragraph', () => {
  const body = '<p style="margin:10px">保留</p>';
  const image = '<span leaf=""><img data-src="abc" style="width:100%"></span>';
  const src = body + '<section style="margin:1px 2px 3px;padding-bottom:1em"><p style="text-align:center">' + image + '</p></section>' + marker;
  const result = tightenArticleEnd(src);
  assert.equal(result.html, body + '<section style="margin:1px 2px 3px;padding-bottom:0;margin-bottom:0"><p style="text-align:center;line-height:0">' + image + '</p></section>' + marker);
  assert.equal(tightenArticleEnd(result.html).html, result.html);
  assert.equal(tightenArticleEnd('<p>图文' + image + '</p>').html, '<p>图文' + image + '</p>');
  assert.equal(tightenArticleEnd('<p style="margin:0 5px">结束</p>' + footer).html, '<p style="margin:0 5px">结束</p>' + footer);
});

test('one click fixes the supplied nested image template while preserving the hidden 10000 marker', () => {
  const before = '<section style="margin-bottom: 24px;">前文</section>';
  const meta = footer.replace('value="3"', 'value="10000"');
  const tail = '<section style="font-size:16px;margin-bottom: 24px;">' +
    '<section style="justify-content:center;display: flex;flex-flow: row;">' +
    '<section style="display:inline-block;width:97%;height: auto;align-self:flex-start;">' +
    '<section style="font-size:14px"><section data-mpa-powered-by="yiban.io" style="margin:0;white-space: normal;">' +
    '<section style="line-height: 2em;"><hr><p style="text-align: center;"><span leaf="">' +
    '<img data-src="image" style="width: 578px !important;" data-ratio="1.5"></span></p>' +
    '</section></section></section></section></section></section>';
  const expected = before + tail.replace('margin-bottom: 24px', 'margin-bottom: 0')
    .replace('text-align: center;', 'text-align: center;line-height:0;') + meta;
  for (const pad of ['', '<p><br></p>']) {
    const fixed = cleanArticleEnd(before + tail + pad + meta);
    assert.equal(fixed.html, expected);
    assert.equal(fixed.changed, 2);
    assert.equal(cleanArticleEnd(fixed.html).html, expected);
  }
  const unrelated = before + '<section style="margin-bottom: 24px;"><p><img data-src="x"></p></section>' + meta;
  assert.equal(cleanArticleEnd(unrelated).html, unrelated);
  const normalized = expected.replace('line-height:0;', 'line-height: 0px;');
  assert.equal(cleanArticleEnd(normalized).html, normalized);
});

test('protects mixed media and repeated columns, and does not alter text in a quoted attribute', () => {
  const html = '<section powered-by="x" style="margin-bottom:12px"><section style="display:flex">' +
    '<p>左栏</p><p><img src="right"></p></section></section>';
  assert.equal(cleanArticleEnd(html).html, html);
  const mixed = '<section powered-by="x" style="margin-bottom:12px"><p>文字<img src="image"></p></section>';
  assert.equal(cleanArticleEnd(mixed).html, mixed);
  const suspicious = '<p title=" style=\'margin-bottom:24px\'" style="margin-bottom:1px">末段</p>';
  assert.equal(tightenArticleEnd(suspicious).html, suspicious.replace('bottom:1px', 'bottom:0'));
});

test('locates only img tags without either source and gives source selection offsets', () => {
  const html = '<!-- <img> --><img alt=">" data-src="ok"><img src=ok><img src="" data-src="  "><img>';
  assert.deepEqual(findMissingImages(html).map(m => html.slice(m.start, m.end)), ['<img src="" data-src="  ">', '<img>']);
  assert.equal(findMissingImages(fixture(1)).length, 10);
  assert.equal(findMissingImages(fixture(2)).length, 0);
});

test('apply strips editor indentation but preserves intentional spaces, comments, attributes and code', () => {
  const src = '<section><p><span>A</span> <b>B</b></p><!-- <x> -->' +
    '<pre><span>x</span>\n  <span>y</span></pre><img title=">\n <"></section>';
  assert.equal(prepareArticleHTML(formatSourceHTML(src)), src);
});
