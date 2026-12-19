'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { devices, paneSize, viewport, preferences } = require('../Erban-source-editor/lib/layout.js');

test('sidebar preferences accept known screen sizes and ignore invalid stored values', () => {
  assert.deepEqual(preferences(null), { collapsed:false, device:390, full:false, code:0, tools:0 });
  assert.deepEqual(preferences({ device:430, collapsed:true, full:'no', tools:-5, code:440 }), {
    collapsed:true, device:430, full:false, code:440, tools:0
  });
  assert.equal(preferences({ device:4200, code:'50vw' }).device,390);
});

test('the divider keeps both panes usable, including when reopening in a narrower window', () => {
  assert.equal(paneSize(1000,0,'code').width,450);
  assert.equal(paneSize(1000,0,'tools').width,540);
  assert.equal(paneSize(1000,396,'tools').width,396);
  for (const view of ['code','tools']) {
    const small = paneSize(707,1200,view);
    assert.equal(small.width,small.max);
    assert.ok(707-small.width >= (view === 'code' ? 318 : 350));
    assert.equal(paneSize(707,10,view).width,small.min);
    assert.ok(small.min >= 280);
  }
});

test('full screen preserves each aspect ratio, continuous reading preserves the CSS layout width', () => {
  assert.ok(Object.keys(devices).length >= 5);
  for (const [key, height] of Object.entries(devices)) {
    const width = Number(key);
    for (const [w,h] of [[240,380],[420,620],[900,1300]]) {
      const full = viewport(width,true,w,h);
      assert.equal(full.width,width);
      assert.equal(full.height,height);
      assert.ok(full.scale > 0 && full.scale <= 1);
      assert.ok(width*full.scale <= w+.01 && height*full.scale <= h+.01);
      const reading = viewport(width,false,w,h);
      assert.equal(reading.width,width);
      assert.ok(Math.abs(reading.height*reading.scale-h)<1);
    }
  }
});
