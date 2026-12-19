'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const source = fs.readFileSync(path.join(__dirname, '../Erban-source-editor/content-main.js'), 'utf8');

function bridge({ api, editor, unrelated, timeout } = {}) {
  const window = new EventTarget();
  window.location = { href: 'https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit' };
  window.__MP_Editor_JSAPI__ = api;
  const document = {
    querySelectorAll() { return []; },
    querySelector(selector) {
      if (selector === '[contenteditable="true"]') return unrelated;
      if (selector.includes('.ProseMirror')) return editor;
      return null;
    },
    getElementById() { return null; }
  };
  const clock = timeout ? (fn) => setTimeout(fn, 1) : setTimeout;
  vm.runInNewContext(source, { window, document, CustomEvent, Event, setTimeout: clock, clearTimeout, console });
  return (type, data) => new Promise(resolve => {
    window.addEventListener('wx-source-editor-resp', e => resolve(e.detail.data), { once: true });
    window.dispatchEvent(new CustomEvent('wx-source-editor-req', { detail: { type, requestId: 'test', ...data } }));
  });
}

test('empty API content stays empty and unexpected responses do not become article text', async () => {
  for (const value of ['', { content: '' }, { html: '' }]) {
    const request = bridge({ api: { invoke: msg => msg.sucCb(value) } });
    assert.equal((await request('GET_CONTENT')).html, '');
  }
  for (const value of [null, { err: 3 }, { success: false, html: 'bad' }]) {
    const request = bridge({ api: { invoke: msg => msg.sucCb(value) } });
    assert.equal((await request('GET_CONTENT')).success, false);
  }
});

test('rejects missing article body without reading or writing unrelated inputs', async () => {
  const unrelated = Object.assign(new EventTarget(), { innerHTML: 'title' });
  const request = bridge({ unrelated });
  assert.equal((await request('GET_CONTENT')).success, false);
  assert.equal((await request('SET_CONTENT', { html: 'x' })).success, false);
  assert.equal(unrelated.innerHTML, 'title');
});

test('fallback handles an empty article, checks for changes, and emits input', async () => {
  const editor = Object.assign(new EventTarget(), { innerHTML: '' });
  let inputs = 0;
  editor.addEventListener('input', () => inputs++);
  const request = bridge({ editor });
  assert.equal((await request('GET_CONTENT')).html, '');
  assert.equal((await request('SET_CONTENT', { html: 'new', expected: '' })).success, true);
  assert.equal((await request('SET_CONTENT', { html: 'other', expected: '' })).success, false);
  assert.equal(inputs, 1);
  assert.equal(editor.innerHTML, 'new');
});

test('API errors and timeouts never trigger a second write through the DOM', async () => {
  const editor = Object.assign(new EventTarget(), { innerHTML: 'old' });
  for (const invoke of [m => m.sucCb({ success: false }), m => m.errCb('failed'), () => {}]) {
    const request = bridge({ api: { invoke }, editor, timeout: true });
    assert.equal((await request('SET_CONTENT', { html: 'new' })).success, false);
    assert.equal(editor.innerHTML, 'old');
  }
});
