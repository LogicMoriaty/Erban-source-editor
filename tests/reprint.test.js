'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const audit = require('../Erban-source-editor/lib/reprint.js');
const pub = require('../Erban-source-editor/lib/publishing.js');

test('grey captions allow several neutral shades, not body black or colored text', () => {
  for (const color of ['rgb(136, 136, 136)','rgb(160, 160, 160)','rgba(0, 0, 0, 0.48)']) {
    assert.equal(audit.gray(color),true);
  }
  for (const color of ['rgb(0, 0, 0)','rgb(62, 62, 62)','rgb(138, 100, 100)','rgb(255, 255, 255)']) {
    assert.equal(audit.gray(color),false);
  }
});

test('only single-line headings and captions center, with ordinary prose always justified', () => {
  assert.equal(audit.alignment('body',1),'justify');
  for (const role of ['heading','caption']) {
    assert.equal(audit.alignment(role,1),'center');
    assert.equal(audit.alignment(role,2),'justify');
  }
});

test('one separating blank line, with the picture and caption kept together', () => {
  assert.equal(audit.gap('body','body',1),'');
  assert.match(audit.gap('body','body',0),/缺/);
  assert.match(audit.gap('caption','body',3),/3/);
  assert.equal(audit.gap('image','caption',0),'');
  assert.equal(audit.gap('gallery','image',0),'');
  assert.equal(audit.gap('body','skip',0),'');
});

test('exclude only an identified trailing Top10, preserving original formatted source offsets', () => {
  const lead = '<p>正文也可以提到 Top10</p>\n';
  const footer = '<p>编辑：甲</p><section>近期热门文章Top10</section><p><a href="https://example.org">1. 一</a></p>';
  assert.equal(pub.bodyEnd(lead),lead.length);
  assert.equal(pub.bodyEnd(lead+footer),lead.length);
  assert.equal(pub.bodyEnd(lead+footer+'<p>结尾之后还有正文</p>'),(lead+footer+'<p>结尾之后还有正文</p>').length);
  assert.equal(pub.bodyEnd('<p><span>未闭合</p>'),null);
});
