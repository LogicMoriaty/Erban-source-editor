// Only edit identified opening tags and simple gaps, never serialize the preview.
(function () {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const u = node ? require('./editor-utils.js') : window.ErbanEditorUtils;
  const pub = node ? require('./publishing.js') : window.ErbanPublishing;
  const audit = node ? require('./reprint.js') : window.ErbanReprint;
  const labels = {size:'字号',line:'行距',indent:'首行缩进',align:'文字对齐',before:'段前距',
    after:'段后距',gap:'段间空行',color:'图注颜色',image:'图片居中'};

  function properties(kind,row) {
    switch (kind) {
      case 'size': return {'font-size':row.role === 'caption' ? '14px' : '16px'};
      case 'line': return {'line-height':'1.75'};
      case 'indent': return {'text-indent':'0'};
      case 'align': return {'text-align':audit.alignment(row.role,row.lines)};
      case 'before': return {'margin-top':'0'};
      case 'after': return {'margin-bottom':'0'};
      case 'color': return row.role === 'caption' && {color:'#888'};
      case 'image': return row.role === 'image' && {'text-align':'center'};
      case 'imageBlock': return row.role === 'image' && {display:'block','margin-left':'auto','margin-right':'auto'};
    }
  }

  // Edit a simple value in place. For shorthands or complex CSS keep the
  // original declarations and append a longhand with matching priority.
  function styled(tag,values) {
    let css = u.attribute(tag,'style');
    for (const [key,value] of Object.entries(values)) {
      const re = new RegExp('((?:^|;)\\s*'+key+'\\s*:\\s*)([-.#%\\w]+)(\\s*(?:!\\s*important\\s*)?)(?=;|$)','ig');
      const simple = !/['"()&\\/]/.test(css) && (css.match(re) || []).length === 1 &&
        !(key.startsWith('margin-') && /(?:^|;)\s*margin\s*:/i.test(css)) && !/(?:^|;)\s*font\s*:/i.test(css);
      if (simple) {
        css = css.replace(re,(_,prefix,old,tail) => prefix+value+tail);
      } else {
        const important = new RegExp('(?:^|;)\\s*(?:'+key+'|margin|font|all)\\s*:[^;]*!\\s*important','i').test(css);
        css += (css.trim() && !/;\s*$/.test(css) ? ';' : '') + key+':'+value+(important?'!important':'');
      }
    }
    return u.updateStyle(tag,css);
  }

  function indexSource(tree,end) {
    const byStart = new Map(), parents = new Map();
    function visit(parent) {
      for (const n of parent.children) {
        if (n.start >= end || n.meta || !/^(p|section|div|figure|figcaption|h[1-6]|img|span|a|strong|b|i|em|font|small|u|s|mark)$/.test(n.name)) continue;
        const style = u.attribute(n.tag,'style');
        if (/(?:^|;)\s*(?:display\s*:\s*(?:none|(?:inline-)?(?:flex|grid|table))|overflow(?:-x)?\s*:\s*(?:auto|scroll)|position\s*:\s*(?:absolute|fixed)|float\s*:\s*(?:left|right)|visibility\s*:\s*hidden)/i.test(style)) continue;
        if (/\s(?:hidden|contenteditable|data-eb-source|data-eb-end)(?=[\s=>])/i.test(n.tag)) continue;
        parents.set(n,parent);
        if (n.end <= end) byStart.set(n.start,n);
        visit(n);
      }
    }
    visit(tree);
    return {byStart,parents};
  }

  function plainBlank(n) {
    if (n.name === '#text') return n.blank;
    if (!n.blank || !/^(p|section|div|span|br)$/.test(n.name)) return false;
    const attrs = n.tag.replace(/\s+(?:style|leaf)\s*=\s*(?:"[^"]*"|'[^']*')/gi,'');
    if (!/^<\w+\s*\/?>$/.test(attrs)) return false;
    const css = u.attribute(n.tag,'style');
    if (!css.split(';').every(item => !item.trim() ||
      /^\s*(?:margin(?:-top|-bottom|-left|-right)?|font-size|line-height|letter-spacing|text-align|white-space|color)\s*:/i.test(item))) return false;
    return n.children.every(plainBlank);
  }

  function gapRange(prev,current,count,parents) {
    // Cross single-paragraph wrappers only. Keep embedded breaks and widgets.
    const wrap = n => {
      const p = parents.get(n);
      return p && p.children.length === 1 && /^(section|div)$/.test(p.name) ? p : null;
    };
    while (parents.get(prev) !== parents.get(current)) {
      if (wrap(prev)) prev = wrap(prev);
      else if (wrap(current)) current = wrap(current);
      else return null;
    }
    const parent = parents.get(current);
    if (!parent || (parent.name && !/^(section|div)$/.test(parent.name))) return null;
    const left = parent.children.indexOf(prev), right = parent.children.indexOf(current);
    if (left < 0 || right-left !== count+1) return null;
    return {prev,current,between:parent.children.slice(left+1,right)};
  }

  function gapEdit(html,{prev,current,between}) {
    if (!between.length) {
      const indent = html.slice(prev.end,current.start);
      if (!/^\s*$/.test(indent)) return null;
      return {start:current.start,end:current.start,text:'<p style="margin:0;line-height:1.75"><span leaf=""><br></span></p>'+indent};
    }
    if (between.length < 2 || !between.every(n=>plainBlank(n) && /^(p|section|div|br)$/.test(n.name) &&
        (html.slice(n.start,n.end).match(/<br\b/gi)||[]).length <= 1)) return null;
    return {start:between[0].end,end:between[between.length-1].end,text:''};
  }

  function plan(html,rows) {
    const end = pub.bodyEnd(html);
    if (end === null) return [];
    const {byStart,parents} = indexSource(u.articleTree(html),end);
    const fixes = [];
    let prev;
    for (const row of rows) {
      const block = byStart.get(row.start);
      if (!block || block.end !== row.end || row.uncertain || row.role === 'skip' || row.manual) {
        prev = null;
        continue;
      }
      row.repairs.forEach((problem,index) => {
        if (!problem) return;
        const {kind,count,targets} = problem;
        const group = {imageBlock:'image',blankBefore:'before',blankAfter:'after'}[kind] || kind;
        const fix = {id:row.start+'-'+kind,start:row.start,kind:group,index};
        const gap = count !== undefined && prev && gapRange(prev,block,count,parents);
        if (kind === 'gap') {
          const edit = gap && gapEdit(html,gap);
          if (edit) fixes.push({...fix,edit});
          return;
        }
        const spacer = kind === 'blankAfter' || kind === 'blankBefore';
        const values = properties(spacer ? group : kind,row);
        if (!values || !targets?.length) return;
        const nodes = targets.map(t=>byStart.get(t));
        const valid = n => {
          if (!n || styled(n.tag,values) === n.tag) return false;
          if (spacer) return gap && gap.between[0] === n && plainBlank(n);
          if (n === block) return true;
          if (kind === 'before' || kind === 'after') {
            let outer = block;
            while (outer !== n) {
              outer = parents.get(outer);
              if (!outer || outer.children.length !== 1 || !/^(section|div)$/.test(outer.name)) return false;
            }
            return true;
          }
          return n.start > block.start && n.end < block.end;
        };
        if (nodes.every(valid)) fixes.push({...fix,nodes,values});
      });
      prev = block;
    }
    return fixes;
  }

  function apply(html,fixes) {
    const edits = [], styles = new Map();
    for (const fix of fixes) {
      if (fix.edit) { edits.push(fix.edit); continue; }
      for (const n of fix.nodes) {
        if (html.slice(n.start,n.start+n.tag.length) !== n.tag) throw new Error('源码已变化，请重新检查');
        if (!styles.has(n)) styles.set(n,{});
        Object.assign(styles.get(n),fix.values);
      }
    }
    for (const [n,values] of styles) {
      edits.push({start:n.start,end:n.start+n.tag.length,text:styled(n.tag,values)});
    }
    // Insertion of a gap and a style edit may begin at the same offset.
    edits.sort((a,b)=>a.start-b.start || a.end-b.end);
    let cursor = 0;
    const parts = [];
    for (const {start,end,text} of edits) {
      if (cursor > start || end > html.length) throw new Error('修复范围重叠，已停止修改');
      parts.push(html.slice(cursor,start),text);
      cursor = end;
    }
    parts.push(html.slice(cursor));
    const result = parts.join('');
    if (!u.articleTree(result)) throw new Error('修复后标签未配对，已保留原稿');
    function translate(offset) {
      let delta = 0;
      for (const edit of edits) {
        if (edit.end > offset) break;
        delta += edit.text.length - (edit.end-edit.start);
      }
      return offset+delta;
    }
    return {html:result,translate};
  }
  const api = {plan,apply,labels};
  if (node) module.exports = api;
  else window.ErbanRepair = api;
})();
