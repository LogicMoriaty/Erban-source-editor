// Recover only our own components. Source offsets, not serialized DOM, delimit the edit.
(function () {
  'use strict';
  const u=window.ErbanEditorUtils;
  const selector='[data-eb-kind="math"],[data-eb-kind="references"]';
  const fail=()=>{throw new Error('无法核对原组件，请刷新正文后重试。原稿未修改');};
  function hex(css) {
    if (/^#[0-9a-f]{6}$/i.test(css)) return css;
    const rgb=css?.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
    return rgb && '#'+rgb.slice(1).map(v=>Number(v).toString(16).padStart(2,'0')).join('');
  }
  // Some editors drop data-* on paste. Require the specific drawing or
  // numbered list structure before offering an edit without a marker.
  function kindOf(el) {
    if (el.matches(selector)) return el.dataset.ebKind;
    const s=el.style;
    if (s.fontSize && s.lineHeight && s.color && el.children.length===1 &&
        ((el.tagName==='SPAN' && s.display==='inline' && el.querySelector(':scope > svg[role="img"][aria-label] > g')) ||
        (el.tagName==='SECTION' && s.overflowX==='auto' && el.querySelector(':scope > span > svg[role="img"][aria-label] > g'))))
      return 'math';
    if (el.tagName==='SECTION' && s.boxSizing==='border-box' && s.maxWidth==='100%' && s.fontFamily &&
        Array.from(el.children).some(n=>n.style.overflowWrap==='anywhere' && n.style.wordBreak==='break-word' &&
        n.firstElementChild?.tagName==='SECTION' && n.firstElementChild.style.fontSize)) return 'references';
  }
  function fromClick(node,body) {
    for (let el=node;el && el!==body;el=el.parentElement) {
      if (el.matches?.('span,section') && kindOf(el)) return el;
    }
  }
  function read(el) {
    const math=kindOf(el)==='math', s=el.style;
    const options={top:parseFloat(s.marginTop),bottom:parseFloat(s.marginBottom),color:hex(s.color)};
    let value, type=s;
    if (math) {
      const svg=el.querySelector('svg');
      if (!svg || el.querySelectorAll('svg').length!==1) fail();
      value=svg.getAttribute('aria-label');
      if (!value?.trim()) fail();
      options.font=el.dataset.ebFont || 'tex';
      options.mode=el.tagName==='SPAN'?'inline':'display';
      options.bold=Number(svg.querySelector('g[stroke-width]')?.getAttribute('stroke-width'))>0;
      options.box=!!s.backgroundColor;
    } else {
      const heading=el.querySelector('strong');
      const list=Array.from(el.children).find(n=>n.style.overflowWrap==='anywhere' || n.style.overflowY==='auto');
      const first=list?.firstElementChild;
      if (!first) fail();
      const marker=first.querySelector(':scope > span')?.textContent.trim();
      const themes=window.ErbanCompose.themes;
      const theme=Object.keys(themes).find(k=>themes[k].paper===hex(s.backgroundColor)) || 'jade';
      options.theme=Object.hasOwn(themes,el.dataset.ebTheme)?el.dataset.ebTheme:theme;
      options.title=heading?.textContent || '';
      options.font=/monospace/i.test(s.fontFamily)?'mono':/\bGeorgia\b/i.test(s.fontFamily)?'serif':'system';
      options.number=!marker?'none':marker.startsWith('[')?'brackets':marker.endsWith('.')?'plain':'digits';
      options.accent=hex(el.dataset.ebAccent) || hex(heading?.parentElement.style.color) ||
        hex(first.querySelector('span')?.style.color) || themes[options.theme].accent;
      options.scroll=!!list.style.maxHeight;
      options.height=parseFloat(list.style.maxHeight);
      options.hint=!!list.nextElementSibling;
      options.gap=el.dataset.ebGap ?? (list.children.length>1?parseFloat(first.style.paddingBottom)*2:10);
      type=first.style;
      options.bold=type.fontWeight==='700';
      // Reconstruct the visible entries, including links edited in WeChat. Never embed a second bibliography.
      value=Array.from(list.children,(item,i)=>{
        if (item.tagName!=='SECTION' || item.querySelector('img,svg,video,iframe,section')) fail();
        const copy=item.cloneNode(true);
        if (marker) copy.querySelector(':scope > span')?.remove();
        for (const a of copy.querySelectorAll('a')) {
          const url=a.getAttribute('href'), label=a.textContent;
          if (!/^https?:\/\//i.test(url)) fail();
          a.replaceWith(url===label || url==='https://doi.org/'+label.replace(/^doi:\s*/i,'')?label:'['+label+']('+url+')');
        }
        const line=copy.textContent.trim();
        if (!line) fail();
        return '['+(i+1)+'] '+line;
      }).join('\n');
    }
    options.size=parseFloat(type.fontSize);
    options.leading=parseFloat(type.lineHeight);
    options.align=type.textAlign;
    return {value,options,math};
  }
  function signature(el) {
    return [kindOf(el),el.tagName,el.querySelector('svg')?.getAttribute('aria-label'),
      el.textContent.replace(/\s+/g,''),...Array.from(el.querySelectorAll('a'),a=>a.getAttribute('href'))].join('\n');
  }
  function target(body,el) {
    const all=Array.from(body.querySelectorAll(selector));
    return {index:all.indexOf(el),count:all.length,id:el.dataset.ebId,kind:kindOf(el),signature:signature(el)};
  }
  function locate(html,target) {
    const tree=u.articleTree(html), items=[];
    if (!tree) fail();
    const tmp=document.createElement('template');
    function walk(node,path) {
      for (const n of node.children) {
        if (n.name==='#text') continue;
        const kind=u.attribute(n.tag,'data-eb-kind');
        if (kind==='math' || kind==='references') { items.push({n,path}); continue; }
        if (target.index===-1 && /^(section|span)$/.test(n.name) &&
            (n.children.some(c=>c.name==='svg' || c.name==='span' && c.children[0]?.name==='svg') ||
             n.children.some(c=>c.name==='section' && /overflow-wrap/i.test(c.tag)))) {
          tmp.innerHTML=html.slice(n.start,n.end);
          const el=tmp.content.firstElementChild;
          if (el && kindOf(el)===target.kind && signature(el)===target.signature) items.push({n,path,inferred:true});
        }
        walk(n,path.concat(n));
      }
    }
    walk(tree,[]);
    const matches=target.index===-1?items.filter(i=>i.inferred):
      target.id?items.filter(({n})=>u.attribute(n.tag,'data-eb-id')===target.id):[];
    const hit=matches.length===1?matches[0]:items.length===target.count && items[target.index];
    if (!hit || hit.n.end>window.ErbanPublishing.bodyEnd(html) ||
        hit.path.some(n=>n.meta || /^(a|pre|code|svg|table)$/.test(n.name))) fail();
    const {n,path}=hit;
    tmp.innerHTML=html.slice(n.start,n.end);
    const el=tmp.content.firstElementChild;
    if (!el || signature(el)!==target.signature || (target.id && el.dataset.ebId!==target.id)) fail();
    return {...read(el),start:n.start,end:n.end,inline:n.name==='span',path};
  }
  function replace(html,edit,piece) {
    const {start,end,path}=edit;
    if (edit.inline && piece.block) {
      const index=path.findLastIndex(n=>/^(p|div|section|h[1-6])$/.test(n.name));
      if (index<0) fail();
      return window.ErbanInsert.splitBlock(html,path.slice(index),start,end,piece.html);
    }
    const fragment=!edit.inline && !piece.block?'<p>'+piece.html+'</p>':piece.html;
    const result=html.slice(0,start)+fragment+html.slice(end);
    if (!u.articleTree(result)) fail();
    return {html:result,start,end:start+fragment.length};
  }
  function stamp(piece) {
    const ids=[];
    piece.html=piece.html.replace(/ data-eb-kind="(math|references)"/g,attr=>{
      const id=crypto.randomUUID();
      ids.push(id);
      return attr+' data-eb-id="'+id+'"';
    });
    return ids;
  }
  window.ErbanComponent={fromClick,target,locate,replace,stamp};
})();
