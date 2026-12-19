'use strict';
// Independent of extension installation. Run only to regenerate the bundled SVG renderer.
const path = require('node:path');
const fs = require('node:fs');
const esbuild = require('esbuild');
const manifest = require.resolve('mathjax-full/package.json');
const target = path.resolve(__dirname,'../Erban-source-editor/vendor');
if (require(manifest).version !== '3.2.2' || esbuild.version !== '0.25.12') throw Error('Unexpected build dependencies');
esbuild.buildSync({
  entryPoints:[path.join(__dirname,'math-entry.js')],
  outfile:path.join(target,'tex-svg.js'), bundle:true, minify:true, format:'iife',
  nodePaths:[path.dirname(path.dirname(manifest))], platform:'browser', target:'es2020',
  banner:{js:'/*! MathJax 3.2.2. Copyright (c) 2009-2022 The MathJax Consortium. Apache-2.0. Custom offline TeX to SVG bundle, see LICENSE-MathJax.txt and tools/math-entry.js. */'}
});
fs.copyFileSync(path.join(path.dirname(manifest),'LICENSE'),path.join(target,'LICENSE-MathJax.txt'));
