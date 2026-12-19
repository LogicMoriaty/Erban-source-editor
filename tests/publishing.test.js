'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const utils = require('../Erban-source-editor/lib/editor-utils.js');
const pub = require('../Erban-source-editor/lib/publishing.js');

const editor = '<p style="text-align:right"><strong><span leaf="">编辑：YourName</span></strong></p>';
const credit = '<section><hr><p><strong><span>来源：Source（如果需要的话在这里回车，下方加上二维码）</span></strong><span><br></span></p>' +
  editor + '<hr><p>转载内容仅代表作者观点</p><p>不代表本平台立场</p><p>如需转载请联系原公众号</p></section>';
const top = '<section><hr><span>近期热门文章Top10</span></section><section><a href="https://mp.weixin.qq.com/s/123">1. 第一篇</a></section><p><img data-src="https://example.org/end" data-fileid="42"></p>';
const template = '<p>这里复制正文</p>' + credit + top + '<p><br></p></section></section>';
const body = '<section><p>正文编辑：小季</p><p>来源：文献</p></section>';
const meta = '<p style="display:none"><mp-style-type data-value="10000"></mp-style-type></p>';
const options = {mode:'original', editor:'小米', source:'来源栏目', qr:'https://example.org/q'};

test('original keeps only the styled signature, recommendations and footer image', () => {
  const model = pub.parseTemplate(template);
  assert.ok(model.reprint);
  assert.equal(pub.renderFooter(model, options), editor.replace('YourName','小米') + top);
  assert.equal(pub.renderFooter(pub.parseTemplate(editor + top), options), editor.replace('YourName','小米') + top);
  assert.throws(() => pub.renderFooter(pub.parseTemplate(editor + top), { ...options, mode:'reprint' }));
});

test('reprint keeps the disclaimer and inserts an optional QR between source and editor, escaping user input', () => {
  const model = pub.parseTemplate(template);
  const out = pub.renderFooter(model, { mode:'reprint', source:'来源 & <来源>', editor:'甲<乙', qr:'https://example.org/q?x=1&b=2' });
  assert.ok(out.includes('来源：来源 &amp; &lt;来源&gt;'));
  assert.ok(out.indexOf('来源：') < out.indexOf('https://example.org/q?x=1&amp;b=2'));
  assert.ok(out.indexOf('https://example.org/q') < out.indexOf('编辑：甲&lt;乙'));
  assert.ok(out.includes('如需转载请联系原公众号'));
  assert.ok(out.endsWith(top));
  assert.doesNotMatch(out,/Source|YourName|这里复制正文|如果需要/);
  const simple = pub.renderFooter(model, {mode:'reprint', editor:'甲'});
  assert.doesNotMatch(simple,/来源：|二维码|YourName/);
  assert.throws(() => pub.renderFooter(model, {mode:'reprint', editor:'小米', qr:'javascript:1'}));
  assert.throws(() => pub.renderFooter(model, {mode:'original', editor:' '}));
});

test('insertion preserves article bytes and hidden metadata, replacing an existing footer only when requested', () => {
  const out = pub.renderFooter(pub.parseTemplate(template), options);
  const original = body + meta;
  const inserted = pub.insertFooter(original, out, false);
  assert.equal(inserted, body + out + meta);
  assert.throws(() => pub.insertFooter(inserted, out, false));
  assert.equal(pub.insertFooter(inserted, out, true), inserted);
  const previous = body + '<section><p>这里复制正文</p>' + credit + top + '<p><br></p></section>' + meta;
  assert.equal(pub.insertFooter(previous, out, true), body + '<section>' + out + '</section>' + meta);
  assert.throws(() => pub.insertFooter(inserted + '<p>追加文字</p>', out, true));
  assert.throws(() => pub.insertFooter('<p>未配对', out, false));
  assert.throws(() => pub.parseTemplate('<section><p>编辑：名字</p><p>正文</p></section>'));
  assert.throws(() => pub.insertFooter(inserted.replace(meta, '<p><a href="https://example.org">其他补充</a></p>' + meta),out,true));
  assert.throws(() => pub.insertFooter(credit.replace('<hr>','<p>正文不可删除</p><hr>') + top,out,true));
});

test('platform-style trailing blank sections are discarded, metadata comes only from the draft', () => {
  const native = credit + top + '<p><span><br></span></p><p><br></p><section><span leaf=""><br></span></section>' + meta;
  const model = pub.parseTemplate(native);
  const result = pub.insertFooter(body + native,pub.renderFooter(model,options),true);
  assert.equal(result,body + editor.replace('YourName','小米') + top + meta);
  assert.equal((result.match(/mp-style-type data/g)||[]).length,1);
});

test('regular library snippets are appended without claiming they are Top10 footers', () => {
  const raw = '<section><p style="font-weight:bold">相关阅读</p></section>';
  const item = pub.parseLibraryItem(raw);
  assert.equal(item.general,true);
  assert.equal(pub.appendSnippet(body + meta,item.html),body + raw + meta);
  assert.throws(() => pub.parseLibraryItem('<p>Top10</p><p>编辑：YourName</p>'));
  assert.throws(() => pub.parseLibraryItem('<p onclick="bad()">危险片段</p>'));
});

test('preflight links each warning to the source, excluding placeholders in comments and literal code', () => {
  const raw = '<!-- YourName --><p>这里复制正文</p><p style="font-size:9px">编辑：YourName</p><img><a href="#">空链接</a><p><br></p>';
  const issues = pub.inspectArticle(raw);
  for (const type of ['placeholder','image','link','spacing','font']) assert.ok(issues.some(i => i.type === type), type);
  assert.equal(issues.filter(i => i.type === 'placeholder').length, 2);
  assert.ok(issues.every(i => raw.slice(i.start,i.end).length));
  assert.equal(pub.inspectArticle('<p>正常</p><pre>YourName</pre>' + meta).length, 0);
  assert.ok(pub.inspectArticle('<p>标签').some(i => i.type === 'markup'));
});

test('preview offsets remain source based after indentation and filtering', () => {
  const raw = '<p>一</p>\n  <script>bad()</script>\n<p><span>第二段</span></p>';
  const mapped = pub.mappedPreview(raw);
  assert.ok(mapped.includes('data-eb-source="' + raw.indexOf('<span>') + '"'));
  assert.doesNotMatch(mapped, /bad\(\)/);
  assert.doesNotMatch(utils.prepareArticleHTML(raw), /data-eb-source/);
});

test('history is deduplicated, bounded and partitioned by draft and article index', () => {
  let snapshots = [];
  for (let i=0;i<12;i++) snapshots = pub.addSnapshot(snapshots, '稿件'+i, '手动');
  assert.equal(pub.addSnapshot(snapshots, '稿件11', '手动').length,10);
  assert.equal(snapshots[0].html,'稿件11');
  assert.equal(snapshots.at(-1).html,'稿件2');
  assert.notEqual(pub.draftKey('?appmsgid=3&itemidx=1'),pub.draftKey('?appmsgid=3&itemidx=2'));
  assert.equal(pub.draftKey('?token=test'), '');
  assert.equal(pub.draftKey('?appmsgid=3&token=abc').includes('abc'),false);
});

test('uploaded reprint yields the supplied original, keeping the source image attributes', {
  skip: !(process.env.ERBAN_REPRINT && process.env.ERBAN_ORIGINAL)
}, () => {
  const load = name => utils.prepareArticleHTML(fs.readFileSync(process.env[name], 'utf8').trim());
  const model = pub.parseTemplate(load('ERBAN_REPRINT'));
  const actual = pub.renderFooter(model, { mode:'original', editor:'YourName' });
  assert.ok(actual === load('ERBAN_ORIGINAL').replace(' data-aistatus="1"', ''));
  const reprint = pub.renderFooter(model, {mode:'reprint',editor:'小米',source:'科普',qr:'https://example.org/qr.jpg'});
  assert.equal(pub.renderFooter(pub.parseTemplate(reprint), {mode:'original',editor:'YourName'}), actual);
});
