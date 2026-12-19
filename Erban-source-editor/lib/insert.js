// Resolve a WeChat selection against the source copy. A guessed offset must never replace text.
(function (root) {
  'use strict';
  const node = typeof module==='object' && module.exports;
  const u = node ? require('./editor-utils.js') : root.ErbanEditorUtils;
  const pub = node ? require('./publishing.js') : root.ErbanPublishing;
  const blocks = /^(p|section|div|h[1-6]|figcaption|blockquote|li)$/;
  const allowed = /^(p|section|div|h[1-6]|figcaption|blockquote|li|ul|ol|span|b|strong|i|em|u|s|sup|sub|small|font|mark)$/;
  const frames='iframe#ueditor_0,iframe[id^="ueditor_"],#js_appmsg_editor iframe,#edui1 iframe,.edui-editor-iframeholder iframe';
  const forbidden='#title,#js_title,#js_digest,#author,[name=title],.wx-source-overlay,[role=dialog],.edui-editor-toolbarbox,#erban-format-row';
  const hosts='#js_appmsg_editor,#edui1,#js_content,#js_editor,#ueditor_0,.edui-editor-iframeholder,.edui-body-container,.ProseMirror,.rich_media_content,.appmsg_editor_area';
  function bodyFor(node) {
    const el=node?.nodeType===1?node:node?.parentElement;
    if (!el || el.closest(forbidden)) return null;
    const doc=el.ownerDocument;
    if (doc!==document && !doc.defaultView?.frameElement?.matches(frames)) return null;
    const body=el.closest('[contenteditable="true"],[contenteditable=""],.ProseMirror,.edui-body-container');
    if (body && (body.closest(hosts) || doc!==document)) return body;
    if (doc!==document && (doc.designMode==='on' || doc.body?.isContentEditable)) return doc.body;
    return null;
  }
  function editableBody() {
    const active=document.activeElement;
    if (active?.matches(frames)) {
      const doc=active.contentDocument;
      if (doc) return bodyFor(doc.getSelection()?.anchorNode) || bodyFor(doc.activeElement);
    }
    const current=bodyFor(document.getSelection()?.anchorNode);
    if (current) return current;
    const candidates=Array.from(document.querySelectorAll('.ProseMirror,[contenteditable="true"],[contenteditable=""],.edui-body-container')).filter(el=>bodyFor(el)===el);
    if (candidates.length===1) return candidates[0];
    for (const frame of document.querySelectorAll(frames)) {
      const doc=frame.contentDocument;
      const body=bodyFor(doc?.getSelection()?.anchorNode) || bodyFor(doc?.body);
      if (body) return body;
    }
    return null;
  }
  function capture(body=editableBody(),range=undefined) {
    if (!body) return null;
    const doc=body.ownerDocument, sel=doc.getSelection();
    if (!range && sel?.rangeCount) range=sel.getRangeAt(0);
    if (!range || !body.contains(range.commonAncestorContainer)) return null;
    const text=range.toString();
    let leaf=range.startContainer, offset=range.startOffset;
    if (range.collapsed && leaf.nodeType!==3) {
      const para=leaf.closest('p');
      if (para && !para.textContent.trim() && !para.querySelector('img,svg,video')) {
        const paragraphs=Array.from(body.querySelectorAll('p'));
        return {text,empty:paragraphs.indexOf(para),paragraphs:paragraphs.map(p=>p.textContent.trim())};
      }
      // Preserve a true element boundary, e.g. after a previous insertion.
      // Count only nodes represented by articleTree.
      const next=leaf.childNodes[offset], prev=leaf.childNodes[offset-1];
      if (leaf===body || !next && !prev || [prev,next].some(n=>n?.matches?.('[data-eb-kind],img,svg,br'))) {
        const included=n=>n.nodeType!==3 || !/^[ \r\n\t]*$/.test(n.data);
        const path=[];
        for (let n=leaf;n!==body;n=n.parentElement) {
          path.unshift(Array.from(n.parentNode.childNodes).filter(included).indexOf(n));
        }
        const slot=Array.from(leaf.childNodes).slice(0,offset).filter(included).length;
        return {text,boundary:{path,slot,dom:body.innerHTML}};
      }
      const edge=(node,first)=>{
        while (node?.nodeType===1 && !node.matches('[data-eb-kind],svg,img,br,[contenteditable="false"]'))
          node=first?node.firstChild:node.lastChild;
        return node?.nodeType===3?node:null;
      };
      leaf=edge(next,true) || edge(prev,false);
      if (!leaf) return {text};
      offset=next?.contains(leaf)?0:leaf.length;
    }
    const walker=doc.createTreeWalker(body,4), texts=[];
    let index=-1,endIndex=-1,endOffset=0;
    while (walker.nextNode()) {
      const n=walker.currentNode;
      if (!n.data.trim()) continue;
      if (range.collapsed && n===leaf) {
        index=endIndex=texts.length;
        endOffset=offset;
      } else if (!range.collapsed && range.intersectsNode(n)) {
        const from=n===range.startContainer?range.startOffset:0;
        const to=n===range.endContainer?range.endOffset:n.length;
        if (to>from) {
          if (index<0) { index=texts.length; offset=from; }
          endIndex=texts.length;
          endOffset=to;
        }
      }
      texts.push(n.data);
    }
    return {text,texts,index,offset,endIndex,endOffset,length:text.length};
  }
  function decode(raw) {
    if (!raw.includes('&') || typeof document==='undefined') return raw;
    const box = document.createElement('textarea');
    box.innerHTML = raw.replace(/</g,'&lt;');
    return box.value;
  }
  function rawOffset(raw,offset) {
    let delta = 0;
    for (const match of raw.matchAll(/&(?:#x[a-f\d]+|#\d+|\w+);/gi)) {
      if (match.index>=offset+delta) break;
      delta += match[0].length-decode(match[0]).length;
    }
    return offset+delta;
  }
  function boundaryAnchor(html,{path,slot,dom}) {
    // A boundary has no text to search for. Require equivalent markup.
    if (html!==dom) {
      const template=document.createElement('template');
      template.innerHTML=html;
      if (template.innerHTML!==dom) return null;
    }
    let parent=u.articleTree(html),chain=[],block;
    if (!parent) return null;
    for (const index of path) {
      parent=parent.children[index];
      if (!parent || !allowed.test(parent.name) || parent.meta || u.attribute(parent.tag,'data-eb-kind') ||
          /overflow(?:-x|-y)?\s*:\s*(auto|scroll)/i.test(u.attribute(parent.tag,'style'))) return null;
      if (blocks.test(parent.name)) { block=parent; chain=[]; }
      chain.push(parent);
    }
    if (slot>parent.children.length || (path.length && !block)) return null;
    const at=parent.children[slot]?.start ?? parent.children.at(-1)?.end ?? (parent.tag?parent.start+parent.tag.length:0);
    if (at>pub.bodyEnd(html)) return null;
    return {start:at,end:at,inline:true,text:'',block,chain,boundary:true};
  }
  function locate(html,selection,format=false) {
    if (selection?.boundary) return boundaryAnchor(html,selection.boundary);
    if (!selection || !(selection.index>=0 || selection.empty>=0)) return null;
    const tree = u.articleTree(html);
    if (!tree) return null;
    const list = [], paragraphs=[];
    (function walk(parent) {
      for (const n of parent.children) {
        if (n.name==='p' && selection.empty>=0) paragraphs.push(n);
        if (n.name==='#text') {
          const text = decode(n.tag);
          if (text.trim()) list.push({n,text});
        } else walk(n);
      }
    })(tree);
    if (selection.empty>=0) {
      const p = paragraphs[selection.empty];
      const rawText = n=>n.name==='#text'?decode(n.tag):n.children.map(rawText).join('');
      if (!p?.blank || paragraphs.length!==selection.paragraphs.length ||
          !paragraphs.every((n,i)=>rawText(n).trim()===selection.paragraphs[i])) return null;
      return anchor(html,p.start+p.tag.length);
    }
    const {texts,index,offset,length,text} = selection;
    if (!texts?.[index] || offset<0 || offset>texts[index].length) return null;
    let startIndex=index, startOffset=offset;
    if (list.length!==texts.length || !list.every((entry,i)=>entry.text===texts[i])) {
      if (list.map(item=>item.text).join('')===texts.join('')) {
        // The platform can split the same text into a different set of leaves.
        let pos=texts.slice(0,index).join('').length+offset;
        startIndex=0;
        while (list[startIndex] && (pos>list[startIndex].text.length ||
            (pos===list[startIndex].text.length && (!offset || length)))) {
          pos-=list[startIndex++].text.length;
        }
        startOffset=pos;
      } else {
        const matches=list.filter(item=>item.text===texts[index]);
        if (matches.length!==1 || texts.indexOf(texts[index])!==texts.lastIndexOf(texts[index]) ||
            offset+length>texts[index].length) return null;
        startIndex=list.indexOf(matches[0]);
      }
    }
    const cutoff=pub.bodyEnd(html);
    let left=length,parts=[];
    for (let i=startIndex;i<list.length;i++) {
      const {n,text:value}=list[i], from=i===startIndex?startOffset:0;
      const take=Math.min(left,value.length-from);
      if (take<0 || (!format && parts.length>100)) return null;
      const a=anchor(html,n.start+rawOffset(n.tag,from),n.start+rawOffset(n.tag,from+take),tree,cutoff,format);
      if (!a.inline) return null;
      if (format) a.leaf=n;
      parts.push(a);
      left-=take;
      if (!left) break;
    }
    if (!parts.length || left || parts.map(p=>p.text).join('')!==text) return null;
    if (parts.length===1) return parts[0];
    return {parts,text,start:parts[0].start,end:parts.at(-1).end,block:parts[0].block,inline:false};
  }

  function anchor(html,start,end=start,tree=u.articleTree(html),cutoff=pub.bodyEnd(html),format=false) {
    const empty = {inline:false,text:''};
    if (!Number.isInteger(start) || !Number.isInteger(end) || start<=0 || end<start || end>html.length) return empty;
    if (!tree || end>cutoff) return empty;
    let block, inline = false, chain=[];
    function descend(parent) {
      for (const n of parent.children) {
        if (n.start>start || n.end<end) continue;
        if (n.name==='#text') { inline=true; return; }
        const allowedHere=allowed.test(n.name) || (format && /^(a|strike|del|ins|big)$/.test(n.name));
        if (n.meta || !allowedHere || u.attribute(n.tag,'data-eb-kind') ||
            u.attribute(n.tag,'contenteditable').toLowerCase()==='false' ||
            /overflow(?:-x|-y)?\s*:\s*(auto|scroll)/i.test(u.attribute(n.tag,'style'))) continue;
        if (blocks.test(n.name)) { block=n; chain=[]; }
        chain.push(n);
        if (start >= n.start+n.tag.length) descend(n);
        if (inline) break;
      }
    }
    descend(tree);
    for (const at of [start,end]) {
      if (/&(?:#x?[\da-f]*|\w*)$/i.test(html.slice(Math.max(0,at-36),at)) && /^[a-z\d]*;/i.test(html.slice(at,at+36))) inline=false;
      if (/[\ud800-\udbff]/.test(html[at-1]) && /[\udc00-\udfff]/.test(html[at])) inline=false;
    }
    inline = inline && !!block;
    return {start,end,inline,block,chain, text:inline?decode(html.slice(start,end)):''};
  }

  function splitBlock(html,chain,start,end,fragment) {
    const b=chain[0];
    if (!b || !/^(p|div|section|h[1-6])$/.test(b.name) || chain.some(n=>!allowed.test(n.name) || n.meta ||
        /\s(?:id|contenteditable|data-eb-kind)\s*=/i.test(n.tag))) throw new Error('该段落不适合拆分，请选择当前段落后');
    const open=chain.map(n=>n.tag).join('');
    const close=chain.slice().reverse().map(n=>'</'+n.name+'>').join('');
    let left=html.slice(b.start,start)+close, right=open+html.slice(end,b.end);
    if (left===open+close) left='';
    if (right===open+close) right='';
    const prefix=html.slice(0,b.start)+left;
    const result=prefix+fragment+right+html.slice(b.end);
    if (!fragment || !u.articleTree(fragment) || !u.articleTree(result) || b.end>pub.bodyEnd(html))
      throw new Error('无法安全拆分该段落，已保留原稿');
    return {html:result,start:prefix.length,end:prefix.length+fragment.length};
  }
  function put(html,a,position,piece) {
    const tree = u.articleTree(html), cutoff = pub.bodyEnd(html);
    if (!tree || cutoff===null) throw new Error('正文标签未配对，请先核对源码');
    let start,end,fragment = piece.html;
    if (position==='end') {
      const last = tree.children.filter(n=>!n.meta).pop();
      start = end = Math.min(cutoff,last?.end || 0);
    } else if (position==='cursor' && a?.boundary && !a.block) {
      start=end=a.start;
      if (!piece.block) fragment='<p>'+fragment+'</p>';
    } else {
      if (!a?.boundary) a = a && anchor(html,a.start,a.end);
      if (!a?.block) throw new Error('无法确定位置，请在正文中定位，或选择正文末尾');
      if (position==='cursor' && a.block.blank && a.block.name==='p') position='after';
      if (position==='after') {
        const b = a.block;
        start = end = b.end;
        if (b.name==='p' && b.blank && /^<p(?:\s+style=(?:"[^"]*"|'[^']*'))?\s*>\s*(?:<span\s+leaf="">\s*)?(?:<br\s*\/?>)?\s*(?:<\/span>\s*)?<\/p>$/i.test(html.slice(b.start,b.end))) start = b.start;
      } else if ((position==='cursor'||position==='replace') && a.inline) {
        start = a.start;
        end = position==='replace' ? a.end : a.start;
        if (piece.block) return splitBlock(html,a.chain,start,end,fragment);
      } else throw new Error('行间内容需要独立段落，请选择当前段落后或正文末尾');
    }
    if ((position==='after'||position==='end') && !piece.block) fragment='<p>'+fragment+'</p>';
    if (end>cutoff || !fragment || !u.articleTree(fragment)) throw new Error('插入位置或内容结构无效');
    const result = html.slice(0,start)+fragment+html.slice(end);
    if (!u.articleTree(result)) throw new Error('插入后标签未配对，已保留原稿');
    return {html:result,start,end:start+fragment.length};
  }
  // These are ordinary one-code-unit characters. No tag or CSS support is
  // required, and either row can be converted back without guessing.
  const scripts={
    baseline:'0123456789+-=()',
    superscript:'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾',
    subscript:'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎'
  };
  function scriptText(text,kind) {
    if (!text || !Object.hasOwn(scripts,kind)) return null;
    let result='';
    for (const c of text) {
      const index=Math.max(scripts.baseline.indexOf(c),scripts.superscript.indexOf(c),scripts.subscript.indexOf(c));
      if (index<0 && kind!=='baseline') return null;
      result+=index<0?c:scripts[kind][index];
    }
    return kind==='baseline' && result===text?null:result;
  }
  function convertedSelection(sel,text) {
    if (!sel?.texts || sel.index<0 || text.length!==sel.text.length) return null;
    const texts=sel.texts.slice();
    let used=0;
    for (let i=sel.index;i<texts.length && used<text.length;i++) {
      const from=i===sel.index?sel.offset:0;
      const take=Math.min(texts[i].length-from,text.length-used);
      if (texts[i].slice(from,from+take)!==sel.text.slice(used,used+take)) return null;
      texts[i]=texts[i].slice(0,from)+text.slice(used,used+take)+texts[i].slice(from+take);
      used+=take;
    }
    return used===text.length?{...sel,texts,text}:null;
  }
  // Restrict native text insertion to one verified text node. A DOM selection
  // may also contain an image, a break or an entire wrapper around that node.
  function textRange(body,sel) {
    if (!body?.isConnected || !sel?.texts || sel.index<0 || sel.index!==sel.endIndex) return null;
    const doc=body.ownerDocument, walker=doc.createTreeWalker(body,4);
    let target, i=0;
    while (walker.nextNode()) {
      const n=walker.currentNode;
      if (!n.data.trim()) continue;
      if (n.data!==sel.texts[i]) return null;
      if (i===sel.index) target=n;
      i++;
    }
    if (!target || i!==sel.texts.length || target.data.slice(sel.offset,sel.endOffset)!==sel.text ||
        target.parentElement.closest('[contenteditable="false"],[data-eb-kind],svg,mp-style-type,pre,code,a')) return null;
    const range=doc.createRange();
    range.setStart(target,sel.offset);
    range.setEnd(target,sel.endOffset);
    return range;
  }
  function scriptReplace(html,a,kind) {
    const replacement=scriptText(a?.text,kind);
    if (!replacement) throw new Error('无法定位上下标字符，请重新选择正文文字');
    let end=replacement.length;
    for (const part of (a.parts || [a]).slice().reverse()) {
      const from=end-part.text.length;
      if (!part.inline || from<0 || a.text.slice(from,end)!==part.text ||
          part.chain.some(n=>n.name==='sup' || n.name==='sub' || /vertical-align\s*:\s*(super|sub)/i.test(n.tag)) ||
          decode(html.slice(part.start,part.end))!==part.text) throw new Error('选区已变化，请重新选择正文文字');
      // Preserve unrelated entities and markup even for a mixed selection on restore.
      const raw=html.slice(part.start,part.end);
      let changed='',last=0;
      if (raw===part.text) {
        changed=replacement.slice(from,end);
        last=raw.length;
      } else for (let i=0;i<part.text.length;i++) {
        const c=replacement[from+i];
        if (c===part.text[i]) continue;
        changed+=raw.slice(last,rawOffset(raw,i))+c;
        last=rawOffset(raw,i+1);
      }
      html=html.slice(0,part.start)+changed+raw.slice(last)+html.slice(part.end);
      end=from;
    }
    if (end!==0) throw new Error('上下标选区不完整，请重新选择');
    return {html,text:replacement};
  }
  function scriptMark(html,a,kind) {
    if (a?.parts) {
      for (const part of a.parts.slice().reverse()) html=scriptMark(html,part,kind).html;
      return {html};
    }
    if (!a?.inline || !a.text || !['superscript','subscript'].includes(kind)) throw new Error('无法安全定位选区，请重新选中正文文字');
    const tag=kind==='superscript'?'sup':'sub';
    const content='<'+tag+' style="vertical-align:'+(tag==='sup'?'super':'sub')+
      ';font-size:0.75em;line-height:0">'+html.slice(a.start,a.end)+'</'+tag+'>';
    return put(html,a,'replace',{html:content,block:false});
  }
  const api = {frames,bodyFor,editableBody,capture,locate,anchor,put,scriptMark,splitBlock,
    scriptText,convertedSelection,textRange,scriptReplace};
  if (node) module.exports = api;
  else root.ErbanInsert = api;
})(globalThis);
