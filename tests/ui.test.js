'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../Erban-source-editor');
const read = file => fs.readFileSync(path.join(root, file));
const manifest = require('../Erban-source-editor/manifest.json');

function themeView(get) {
  const window = {};
  let notify;
  const storage = { local:{ get }, onChanged:{ addListener(fn) { notify = fn; } } };
  vm.runInNewContext(read('lib/theme.js').toString(), { window, chrome:{storage} });
  const view = { dataset:{}, querySelectorAll:() => [] };
  window.ErbanTheme.mount(view);
  return { view, notify };
}

test('theme defaults to dark when a preference is absent, invalid or inaccessible', async () => {
  for (const get of [
    async () => ({}),
    async () => ({'erban.theme':'unexpected'}),
    async () => { throw new Error('unavailable'); }
  ]) {
    const { view } = themeView(get);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(view.dataset.ebTheme, 'dark');
  }
});

test('a late storage read cannot overwrite a newer theme choice in another window', async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const { view, notify } = themeView(() => pending);
  notify({ 'erban.theme':{ newValue:'light' } },'local');
  finish({ 'erban.theme':'dark' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(view.dataset.ebTheme,'light');
  notify({ 'erban.theme':{ newValue:'dark' } },'sync');
  assert.equal(view.dataset.ebTheme,'light');
  notify({ 'erban.theme':{ oldValue:'light' } },'local');
  assert.equal(view.dataset.ebTheme,'dark');
});

test('toolbar and extension icons are PNGs at the declared sizes', () => {
  const sizes = new Set();
  for (const icons of [manifest.action.default_icon, manifest.icons]) {
    for (const [size, file] of Object.entries(icons)) {
      const png = read(file);
      assert.equal(png.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
      assert.equal(png.readUInt32BE(16), Number(size), file);
      assert.equal(png.readUInt32BE(20), Number(size), file);
      sizes.add(Number(size));
    }
  }
  assert.deepEqual([...sizes].sort((a,b) => a-b), [16,24,32,48,64,128]);
  const brand = manifest.icons['64'];
  assert.ok(manifest.web_accessible_resources.some(entry => entry.resources.includes(brand)));
  assert.ok(read(manifest.action.default_popup).includes(brand));
});

test('popup label follows the current view and stays disabled without an editor', () => {
  const script = read('popup.js').toString();
  for (const [status, action] of [
    [undefined, '打开源码编辑器'],
    [{ connected:true }, '打开源码编辑器'],
    [{ connected:true, dialogOpen:true }, '关闭源码编辑器'],
    [{ connected:true, dialogOpen:true, toolOpen:true }, '返回源码编辑器'],
    [{ connected:true, dialogOpen:true, toolOpen:true, direct:true }, '返回微信正文']
  ]) {
    const fields = { statusDot:{}, statusText:{}, openEditorBtn:{ addEventListener() {} }, actionText:{} };
    const tabs = {
      query(query, respond) { respond([{ id:1, url:'https://mp.weixin.qq.com/cgi-bin/appmsg' }]); },
      sendMessage(id, msg, respond) { assert.equal(msg.type, 'GET_STATUS'); respond(status); }
    };
    vm.runInNewContext(script, {
      document:{ getElementById: id => fields[id] }, navigator:{ platform:'Win32' },
      chrome:{ tabs, runtime:{} }, window:{ ErbanTheme:{ mount() {} } }
    });
    assert.equal(fields.actionText.textContent, action);
    assert.equal(fields.openEditorBtn.disabled, !status);
  }
});
