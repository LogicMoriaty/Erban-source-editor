'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const {
  findTextMatches,
  formatSourceHTML,
  getScrollTopForTextOffset,
  highlightHTMLSource,
  isToggleShortcut,
  isSupportedImportFile,
  mergeParagraphStyle,
  prepareLoadedHTML,
  preparePreviewHTML
} = require('../Erban-source-editor/lib/editor-utils.js');

function event(overrides) {
  return Object.assign({
    key: 'e',
    code: 'KeyE',
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false
  }, overrides);
}

test('recognizes Ctrl+Shift+E and Meta+Shift+E as the editor toggle shortcut', () => {
  assert.equal(isToggleShortcut(event({ ctrlKey: true, shiftKey: true })), true);
  assert.equal(isToggleShortcut(event({ metaKey: true, shiftKey: true, key: 'E' })), true);
});

test('rejects incomplete or unrelated shortcut events', () => {
  assert.equal(isToggleShortcut(event({ ctrlKey: true })), false);
  assert.equal(isToggleShortcut(event({ ctrlKey: true, shiftKey: true, key: 'r', code: 'KeyR' })), false);
  assert.equal(isToggleShortcut(event({ ctrlKey: true, shiftKey: true, altKey: true })), false);
});

test('accepts html, htm, and txt files for import', () => {
  assert.equal(isSupportedImportFile({ name: 'article.html' }), true);
  assert.equal(isSupportedImportFile({ name: 'ARTICLE.HTM' }), true);
  assert.equal(isSupportedImportFile({ name: 'snippet.txt' }), true);
  assert.equal(isSupportedImportFile({ name: 'image.png' }), false);
});

function stripFormattingWhitespace(html) {
  return html.replace(/>\s+</g, '><').trim();
}

test('formats loaded editor html with indentation without changing layout markup', () => {
  const raw = '<section data-pm-slice="1 1 []"><p style="line-height:2.5;text-align:center"><span style="-webkit-tap-highlight-color: transparent;">你相信吗 ?</span><img class="rich_pages wxw-img" data-croporisrc="https://example.com/original.png" data-src="https://example.com/rendered.png"></p></section>';
  const result = prepareLoadedHTML(raw);

  assert.match(result, /\n  <p/);
  assert.match(result, /\n    <span/);
  assert.equal(stripFormattingWhitespace(result), raw);
  assert.match(result, /style="line-height:2\.5;text-align:center"/);
  assert.match(result, /data-pm-slice="1 1 \[\]"/);
  assert.match(result, /data-croporisrc="https:\/\/example\.com\/original\.png"/);
  assert.doesNotMatch(result, /font-size:\s*16px/);
  assert.doesNotMatch(result, /line-height:\s*1\.75/);
});

test('source formatter preserves horizontal swipe containers and image attributes', () => {
  const raw = '<section style="display:flex;width:200%;overflow-x:auto"><section style="width:50%;flex-shrink:0"><img data-src="https://example.com/one.png" data-backw="500"></section><section style="width:50%;flex-shrink:0"><img data-src="https://example.com/two.png" data-backh="600"></section></section>';
  const result = formatSourceHTML(raw);

  assert.match(result, /\n  <section style="width:50%;flex-shrink:0">/);
  assert.equal(stripFormattingWhitespace(result), raw);
  assert.match(result, /style="display:flex;width:200%;overflow-x:auto"/);
  assert.match(result, /data-backw="500"/);
  assert.match(result, /data-backh="600"/);
});

test('formatted source renders the same preview html as unformatted fixture source', () => {
  const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/example2.html'), 'utf8');
  const sourceLikeEditorAPI = fixture.replace(/>\s+</g, '><').trim();
  const formatted = formatSourceHTML(sourceLikeEditorAPI);

  assert.notEqual(formatted, sourceLikeEditorAPI);
  assert.match(formatted, /\n\s+<section/);
  assert.equal(preparePreviewHTML(formatted), preparePreviewHTML(sourceLikeEditorAPI));
});

test('highlights html source while escaping rendered markup', () => {
  const result = highlightHTMLSource('<section style="color:red">Hi & bye</section><!-- note -->');

  assert.match(result, /wx-src-token-tag/);
  assert.match(result, /wx-src-token-attr/);
  assert.match(result, /wx-src-token-string/);
  assert.match(result, /wx-src-token-comment/);
  assert.match(result, /&lt;/);
  assert.match(result, /section/);
  assert.match(result, /Hi &amp; bye/);
  assert.doesNotMatch(result, /<section style/);
});

test('syntax highlight keeps a renderable final line when source ends with newline', () => {
  assert.doesNotMatch(highlightHTMLSource('first\nsecond'), /wx-src-token-tail/);
  assert.match(highlightHTMLSource('first\nsecond\n'), /\n<span class="wx-src-token-tail">&#8203;<\/span>$/);
  assert.match(highlightHTMLSource('<section>done<\/section>\r\n'), /\r\n<span class="wx-src-token-tail">&#8203;<\/span>$/);
});

test('finds text matches with case sensitivity options', () => {
  assert.deepEqual(findTextMatches('Alpha alpha ALPHA', 'alpha'), [
    { start: 0, end: 5 },
    { start: 6, end: 11 },
    { start: 12, end: 17 }
  ]);
  assert.deepEqual(findTextMatches('Alpha alpha ALPHA', 'alpha', { caseSensitive: true }), [
    { start: 6, end: 11 }
  ]);
  assert.deepEqual(findTextMatches('abc', ''), []);
});

test('calculates scroll position for a text offset so find can reveal matches', () => {
  const text = Array.from({ length: 80 }, (_, index) => 'line ' + index).join('\n');
  const offset = text.indexOf('line 60');

  assert.equal(getScrollTopForTextOffset(text, offset, { lineHeight: 20, viewportHeight: 200 }), 1110);
  assert.equal(getScrollTopForTextOffset(text, 0, { lineHeight: 20, viewportHeight: 200 }), 0);
});

test('prepares preview html by removing active content and preserving layout styles', () => {
  const html = '<section style="display:flex;width:200%;overflow-x:auto" onclick="bad()"><script>alert(1)</script><img data-src="https://example.com/a.png"><a href="javascript:alert(1)">x</a></section>';
  const result = preparePreviewHTML(html);

  assert.match(result, /display:flex/);
  assert.match(result, /width:200%/);
  assert.match(result, /overflow-x:auto/);
  assert.match(result, /src="https:\/\/example\.com\/a\.png"/);
  assert.doesNotMatch(result, /<script/i);
  assert.doesNotMatch(result, /onclick=/i);
  assert.doesNotMatch(result, /javascript:/i);
});

test('preserves paragraph text alignment while adding WeChat paragraph defaults', () => {
  const result = mergeParagraphStyle(
    'text-align: center;color: rgb(255, 76, 65);',
    'margin:0;font-size:16px;line-height:1.75;'
  );

  assert.match(result, /margin:\s*0/);
  assert.match(result, /font-size:\s*16px/);
  assert.match(result, /line-height:\s*1\.75/);
  assert.match(result, /text-align:\s*center/);
});

test('keeps real article fixture layout and image markers in preview html', () => {
  const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/example2.html'), 'utf8');
  const result = preparePreviewHTML(fixture);

  assert.match(result, /两头蛇/);
  assert.match(result, /display:\s*flex/);
  assert.match(result, /overflow-x:\s*auto/);
  assert.match(result, /rich_pages wxw-img/);
  assert.match(result, /src="https:\/\/mmbiz\.qpic\.cn/);
});

test('preview stylesheet supports WeChat links and does not collapse swipe tracks', () => {
  const css = fs.readFileSync(path.join(__dirname, '../Erban-source-editor/editor.css'), 'utf8');

  assert.doesNotMatch(css, /\.wx-source-preview-content\s*\{[^}]*text-align:\s*justify\s*!important/s);
  assert.doesNotMatch(css, /\.wx-source-preview-content\s+\*\s*\{[^}]*max-width:\s*100%\s*!important/s);
  assert.match(css, /\.wx-source-preview-content\s+a\.normal_text_link::before/);
  assert.match(css, /\.wx-source-preview-content\s+\[style\*="width: 200%"\]/);
  assert.match(css, /\.wx-source-preview-content\s+\[style\*="width: 300%"\]/);
});

test('editor surface includes syntax highlighting and find controls', () => {
  const css = fs.readFileSync(path.join(__dirname, '../Erban-source-editor/editor.css'), 'utf8');
  const script = fs.readFileSync(path.join(__dirname, '../Erban-source-editor/content-isolated.js'), 'utf8');

  assert.match(css, /\.wx-source-highlight/);
  assert.match(css, /\.wx-src-token-tag/);
  assert.match(script, /id="wsrc-searchbar"/);
  assert.match(script, /id="wsrc-find-input"/);
  assert.match(script, /highlightHTMLSource/);
  assert.match(script, /scrollSelectionIntoView/);
  assert.match(script, /getScrollTopForTextOffset/);
  assert.match(script, /toLowerCase\(\) === 'f'/);
});

test('editor gutter textarea and highlight share exact code metrics', () => {
  const css = fs.readFileSync(path.join(__dirname, '../Erban-source-editor/editor.css'), 'utf8');

  assert.match(css, /--eb-code-font:\s*"JetBrains Mono", "Cascadia Code", "Consolas", "Menlo", "Monaco", "Liberation Mono", "Noto Sans Mono CJK SC", monospace/);
  assert.match(css, /--eb-code-font-size:\s*13\.5px/);
  assert.match(css, /--eb-code-line-height:\s*22px/);
  assert.match(css, /--eb-code-padding-y:\s*14px/);
  assert.match(css, /--eb-code-scrollbar-size:\s*6px/);
  assert.match(css, /\.wx-source-line-numbers\s*\{[^}]*font-family:\s*var\(--eb-code-font\)/s);
  assert.match(css, /\.wx-source-line-numbers\s*\{[^}]*font-size:\s*var\(--eb-code-font-size\)/s);
  assert.match(css, /\.wx-source-line-numbers\s*\{[^}]*line-height:\s*var\(--eb-code-line-height\)/s);
  assert.match(css, /\.wx-source-line-numbers\s*\{[^}]*padding:\s*var\(--eb-code-padding-y\) 10px var\(--eb-code-padding-y\) 0/s);
  assert.match(css, /\.wx-source-line-numbers\s*\{[^}]*overflow-x:\s*scroll/s);
  assert.match(css, /\.wx-source-line-numbers\s*\{[^}]*overflow-y:\s*hidden/s);
  assert.match(css, /\.wx-source-highlight,\s*\n\.wx-source-textarea\s*\{[^}]*font-family:\s*var\(--eb-code-font\)/s);
  assert.match(css, /\.wx-source-highlight,\s*\n\.wx-source-textarea\s*\{[^}]*font-size:\s*var\(--eb-code-font-size\)/s);
  assert.match(css, /\.wx-source-highlight,\s*\n\.wx-source-textarea\s*\{[^}]*line-height:\s*var\(--eb-code-line-height\)/s);
  assert.match(css, /\.wx-source-highlight,\s*\n\.wx-source-textarea\s*\{[^}]*padding:\s*var\(--eb-code-padding-y\) 18px/s);
  assert.match(css, /\.wx-source-highlight,\s*\n\.wx-source-textarea\s*\{[^}]*letter-spacing:\s*0/s);
  assert.match(css, /\.wx-source-highlight,\s*\n\.wx-source-textarea\s*\{[^}]*font-variant-ligatures:\s*none/s);
  assert.match(css, /\.wx-source-highlight\s*\{[^}]*overflow:\s*scroll/s);
  assert.match(css, /\.wx-source-textarea::-webkit-scrollbar\s*\{[^}]*width:\s*var\(--eb-code-scrollbar-size\)/s);
  assert.match(css, /\.wx-source-textarea::-webkit-scrollbar\s*\{[^}]*height:\s*var\(--eb-code-scrollbar-size\)/s);
  assert.match(css, /\.wx-source-highlight::-webkit-scrollbar,[\s\S]*?\.wx-source-line-numbers::-webkit-scrollbar\s*\{[^}]*height:\s*var\(--eb-code-scrollbar-size\)/s);
  assert.doesNotMatch(css, /\.wx-src-token-comment\s*\{[^}]*font-style:\s*italic/s);
});
