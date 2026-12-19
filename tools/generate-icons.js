'use strict';

// Optional developer command. Browser releases already include the raster icons.
const path = require('node:path');
const sharp = require('sharp');
const dir = path.resolve(__dirname, '../Erban-source-editor/icons');
async function generate() {
  for (const size of [16, 24, 32, 48, 64, 128, 256]) {
    await sharp(path.join(dir, 'erban.svg'), { density:288 })
      .resize(size,size)
      .png()
      .toFile(path.join(dir,'icon' + size + '.png'));
  }
}
generate().catch(err => { console.error(err); process.exitCode = 1; });
