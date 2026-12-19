// Text formatting never replaces a selection with clipboard text or runs
// removeFormat. Keep every original text slice and edit inline shells only.
(function(root) {
  'use strict';
  const node=typeof module==='object' && module.exports;
  const u=node?require('./editor-utils.js'):root.ErbanEditorUtils;
  const insert=node?require('./insert.js'):root.ErbanInsert;
  const defaultColor='#ffef99';
  const validColor=value=>typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value);
  const emphasis=/^(strong|b|i|em|u|s|sup|sub|strike|del|ins|mark|font|big|small)$/;
  const typography=/^(?:color|font(?:-[a-z-]+)?|text-decoration(?:-[a-z-]+)?|text-shadow|text-transform|letter-spacing|word-spacing|vertical-align|line-height|background-color|-webkit-text-fill-color)$/i;
  const invalid=()=>{ throw new Error('无法核对正文选区，请重新选中文字。未写入'); };

  // Keep the original spelling of other declarations. Semicolons in entities,
  // quoted font names and url(...) are not declaration boundaries.
  function cleanCss(css,backgroundOnly) {
    let quote='',depth=0,from=0,out='';
    for (let i=0;i<=css.length;i++) {
      const c=css[i];
      if (c==='\\') { i++; continue; }
      if (quote) { if (quote===c) quote=''; continue; }
      if (c==='"' || c==="'") { quote=c; continue; }
      if (c==='&') {
        const entity=css.slice(i,i+40).match(/^&(?:#\d+|#x[\da-f]+|\w+);/i);
        if (entity) { i+=entity[0].length-1; continue; }
      }
      if (c==='(') depth++;
      if (c===')') depth--;
      if (depth || (c!==';' && i<css.length)) continue;
      const declaration=css.slice(from,i+1);
      const property=declaration.split(':',1)[0].trim();
      const background=/^background-color$/i.test(property) || (/^background$/i.test(property) &&
          !/(?:url|gradient|image-set)\s*\(/i.test(declaration));
      if (!background && (backgroundOnly || !typography.test(property))) out+=declaration;
      from=i+1;
    }
    if (quote || depth || from<css.length) return css;
    return out;
  }
  function cleared(n,backgroundOnly) {
    if (n.name!=='span' && !emphasis.test(n.name)) return n.tag;
    let tag=n.tag.replace(/\s+([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g,
      (attr,key,dq,sq,bare)=>{
        if (!backgroundOnly && n.name==='font' && /^(size|color|face)$/i.test(key)) return '';
        if (key.toLowerCase()!=='style' || bare!==undefined) return attr;
        const css=dq??sq, keep=cleanCss(css,backgroundOnly);
        if (backgroundOnly && css===keep) return attr;
        if (!keep.trim()) return '';
        return attr.slice(0,attr.length-1-css.length)+keep+attr.slice(-1);
      });
    if (!backgroundOnly && emphasis.test(n.name)) tag=tag.replace(/^<[\w-]+/,'<span');
    return tag!==n.tag && /^<span\s*>$/i.test(tag)?'':tag;
  }
  function painted(chain,color,rgb) {
    // Only the innermost solid color is visible. The platform can serialize
    // the same paint as a hex triplet, rgb() or opaque rgba().
    for (let i=chain.length-1;i>=0;i--) {
      const css=u.attribute(chain[i].tag,'style').toLowerCase().replace(/\s+|!important/g,'');
      const prop=css.split(';').findLast(rule=>/^background(?:-color)?:/.test(rule));
      if (!prop) continue;
      const value=prop.slice(prop.indexOf(':')+1);
      return value===color.toLowerCase() || value==='rgb('+rgb.join(',')+')' ||
        value==='rgba('+rgb.join(',')+',1)';
    }
    return false;
  }
  function append(runs,selected,value) {
    if (!value) return;
    const previous=runs.at(-1);
    if (previous?.selected===selected) previous.value+=value;
    else runs.push({selected,value});
  }
  function apply(html,selection,action,color=defaultColor) {
    const highlight=action==='highlight';
    const backgroundOnly=highlight || action==='unhighlight';
    if (!backgroundOnly && action!=='clear') invalid();
    if (highlight && !validColor(color)) throw new Error('请选择有效的荧光笔颜色');
    const rgb=highlight?color.slice(1).match(/../g).map(pair=>parseInt(pair,16)):[];
    const paint='<span style="background-color: rgb('+rgb.join(', ')+');">';
    if (!selection?.text?.trim() || selection.text.length!==selection.length) invalid();
    // DOM ranges include indentation between paragraphs. The source index
    // counts only nonblank leaves. Retain those spaces in the raw HTML.
    if (selection.endIndex>selection.index) {
      const {texts,index,endIndex,offset,endOffset}=selection;
      const text=texts[index].slice(offset)+texts.slice(index+1,endIndex).join('')+texts[endIndex].slice(0,endOffset);
      if (text.replace(/\s/g,'')!==selection.text.replace(/\s/g,'')) invalid();
      selection={...selection,text,length:text.length};
    }
    const at=insert.locate(html,selection,true);
    if (!at?.text || at.text!==selection.text) invalid();
    const touched=new Set(),leaves=new Map(),roots=new Map();
    for (const part of at.parts || [at]) {
      const chain=part.chain.slice(1);
      if (highlight && painted(chain,color,rgb)) continue;
      const inner=chain.at(-1);
      // WeChat marks the innermost span as a leaf. Put the background
      // outside it, so the leaf still contains just the original text.
      const existing=chain.find(n=>cleared(n,backgroundOnly)!==n.tag);
      const first=existing || (highlight &&
        (inner?.name==='span' && /\sleaf(?:\s|=|>)/i.test(inner.tag)?inner:part.leaf));
      if (!first) continue;
      roots.set(first.start,first);
      leaves.set(part.leaf.start,part);
      touched.add(part.leaf.start);
      for (const n of chain) touched.add(n.start);
    }
    function split(n) {
      if (!touched.has(n.start)) return [{selected:false,value:html.slice(n.start,n.end)}];
      const runs=[];
      if (n.name==='#text') {
        const part=leaves.get(n.start);
        append(runs,false,html.slice(n.start,part.start));
        append(runs,true,html.slice(part.start,part.end));
        append(runs,false,html.slice(part.end,n.end));
        return runs;
      }
      const closeStart=html.lastIndexOf('</',n.end-1);
      if (closeStart<n.start+n.tag.length) invalid();
      const close=html.slice(closeStart,n.end);
      let cursor=n.start+n.tag.length;
      for (const child of n.children) {
        append(runs,false,html.slice(cursor,child.start));
        for (const run of split(child)) append(runs,run.selected,run.value);
        cursor=child.end;
      }
      append(runs,false,html.slice(cursor,closeStart));
      if (runs.length>1 && (n.name==='a' || /\s(?:id|contenteditable)\s*=/i.test(n.tag))) {
        throw new Error('选区会拆开链接或带标识的元素，请缩小选区。未写入');
      }
      const clean=cleared(n,backgroundOnly);
      for (const run of runs) {
        const tag=run.selected?clean:n.tag;
        if (tag) run.value=tag+run.value+(!backgroundOnly && tag!==n.tag && emphasis.test(n.name)?'</span>':close);
      }
      return runs;
    }
    let result='',offset=0;
    for (const n of roots.values()) {
      if (n.start<offset) invalid();
      result+=html.slice(offset,n.start);
      for (const run of split(n)) result+=highlight && run.selected?paint+run.value+'</span>':run.value;
      offset=n.end;
    }
    result+=html.slice(offset);
    if (!u.articleTree(result) || u.rawArticleText(html)!==u.rawArticleText(result)) invalid();
    return result;
  }

  // Comparison uses inert fragments only. Never serialize these fragments
  // back into the article. Track media and links even when they have no text.
  function content(html) {
    const tpl=document.createElement('template');
    tpl.innerHTML=u.prepareArticleHTML(html);
    const entries=[];
    for (const el of tpl.content.querySelectorAll('*')) {
      const name=el.localName;
      if (!/^(a|br|hr|img|video|audio|iframe|object|svg|canvas|source|mp-.*|wx-.*)$/.test(name)) continue;
      const key=name==='a'?el.getAttribute('href'):name==='svg'?el.getAttribute('aria-label'):
        el.getAttribute('data-src') || el.getAttribute('src') || el.getAttribute('data-value');
      entries.push([name,key,name==='a'?el.textContent:null]);
    }
    return {text:tpl.content.textContent,objects:JSON.stringify(entries)};
  }
  const same=(a,b)=>a.text===b.text && a.objects===b.objects;
  function liveTextMatches(html,stored) {
    // The editor may add zero-width caret placeholders to its live view.
    const text=s=>s.replace(/[\u200b\ufeff]/g,'').replace(/\u00a0/g,' ').trim();
    return text(content(html).text)===text(stored.text);
  }
  function loss(before,after,sel) {
    if (before.text===after.text) {
      const old=JSON.parse(before.objects),current=JSON.parse(after.objects);
      let i=0;
      for (const item of old) if (JSON.stringify(item)===JSON.stringify(current[i])) i++;
      return current.length<old.length && i===current.length;
    }
    if (!after.text && !JSON.parse(after.objects).length) return true;
    const start=sel.texts.slice(0,sel.index).join('').length+sel.offset;
    return before.text.slice(start,start+sel.length)===sel.text &&
      before.text.slice(0,start)+before.text.slice(start+sel.length)===after.text;
  }

  // Source writes can merge or split leaves. Restore the range only when
  // the complete text sequence still matches the captured document.
  function reselect(body,sel) {
    if (!body?.isConnected || !sel?.texts) return;
    const doc=body.ownerDocument,walker=doc.createTreeWalker(body,4);
    const start=sel.texts.slice(0,sel.index).join('').length+sel.offset;
    const end=start+sel.text.length;
    const r=doc.createRange(),parts=[];
    let pos=0;
    while (walker.nextNode()) {
      const n=walker.currentNode;
      if (!n.data.trim()) continue;
      parts.push(n.data);
      if (start>=pos && start<pos+n.length) r.setStart(n,start-pos);
      if (end>pos && end<=pos+n.length) r.setEnd(n,end-pos);
      pos+=n.length;
    }
    if (parts.join('')!==sel.texts.join('') || r.toString()!==sel.text) return;
    body.focus({preventScroll:true});
    const current=doc.getSelection();
    current.removeAllRanges();
    current.addRange(r);
  }
  const api={apply,content,same,loss,liveTextMatches,reselect,defaultColor,validColor};
  if (node) module.exports=api;
  else root.ErbanFormat=api;
})(globalThis);
