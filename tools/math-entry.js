// Entry for the optional vendor rebuild. No page scanning, external fonts or loaders.
const {mathjax} = require('mathjax-full/js/mathjax.js');
const {TeX} = require('mathjax-full/js/input/tex.js');
const {SVG} = require('mathjax-full/js/output/svg.js');
const {liteAdaptor} = require('mathjax-full/js/adaptors/liteAdaptor.js');
const {RegisterHTMLHandler} = require('mathjax-full/js/handlers/html.js');
require('mathjax-full/js/input/tex/ams/AmsConfiguration.js');
require('mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js');
require('mathjax-full/js/input/tex/braket/BraketConfiguration.js');
require('mathjax-full/js/input/tex/cancel/CancelConfiguration.js');
require('mathjax-full/js/input/tex/physics/PhysicsConfiguration.js');

let adaptor, document;
globalThis.ErbanTeX = function (tex, display) {
  if (!document) {
    if (!adaptor) {
      adaptor = liteAdaptor();
      RegisterHTMLHandler(adaptor);
    }
    const input = new TeX({
      packages:['base','ams','boldsymbol','braket','cancel','physics'],
      maxBuffer:8192, maxMacros:500,
      formatError:(_,error)=>{ throw new Error(error.message); }
    });
    const output = new SVG({ fontCache:'none', internalSpeechTitles:false });
    document = mathjax.document('',{InputJax:input,OutputJax:output});
  }
  try {
    document.inputJax[0].reset();
    const container = document.convert(tex,{display,em:16,ex:8,containerWidth:384});
    return adaptor.innerHTML(container);
  } catch (err) {
    document = null;
    throw err;
  }
};
