// Read only the rendered copy. No calls to the platform, no rewriting the source.
(function () {
  'use strict';
  const blocks = 'p,section,div,h1,h2,h3,h4,h5,h6,figure,figcaption';
  const special = 'pre,table,blockquote,ul,ol,svg,video,audio,hr,mp-style-type,[data-eb-kind="references"],section[data-eb-kind="math"]';
  const compact = s => s.replace(/[\s\u200b-\u200d\ufeff]/g,'');
  const px = s => parseFloat(s) || 0;
  const different = (a,b) => Math.abs(a-b) > .1;
  const labels = { body:'正文', heading:'小标题', caption:'图注', image:'图片', skip:'跳过' };

  // Accept neutral medium grays, including black with opacity on a white page.
  function gray(color) {
    const rgb = color.match(/^rgba?\(([\d.,\s]+)\)$/);
    if (!rgb) return false;
    const [r,g,b,a=1] = rgb[1].split(',').map(Number);
    const channels = [r,g,b].map(c => c*a + 255*(1-a));
    const high = Math.max(...channels), low = Math.min(...channels);
    return high-low <= 12 && low >= 70 && high <= 205;
  }
  function alignment(role,lines) {
    return role !== 'body' && lines === 1 ? 'center' : 'justify';
  }
  function gap(before,after,count) {
    if (!before || before === 'gallery' || before === 'skip' || after === 'skip') return '';
    if (before === 'image' && after === 'caption' && count === 0) return '';
    if (count === 0) return '与上一段之间缺 1 行空行';
    return count > 1 ? '段间有 ' + count + ' 行空行，应留 1 行' : '';
  }
  function infer(el,runs,text,previous,blanks) {
    if (el.matches('h1,h2,h3,h4,h5,h6,[role="heading"]')) return 'heading';
    if (el.matches('figcaption') || /^(?:图注|图说|图源|图片来源|图\s*\d+)[：:、.。\s]/.test(text)) return 'caption';
    if ((previous === 'image' || previous === 'gallery') && (runs.some(s => px(s.fontSize) === 14 || gray(s.color)) ||
        (!blanks && text.length <= 60 && !/[。？！]$/.test(text)))) return 'caption?';
    if (text.length <= 64 && runs.every(s => Number(s.fontWeight) >= 600)) return 'heading?';
    return 'body';
  }

  // Group fragments by vertical overlap. One line may contain many styled spans.
  function textInfo(el) {
    const walker = document.createTreeWalker(el,NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    const range = document.createRange();
    const runs = [], elements = [];
    let text = '', lines = 0, lastBottom = -Infinity, leading = 0, trailing = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === 'BR' && node.getClientRects().length) {
          if (text) trailing++;
          else leading++;
        }
        continue;
      }
      if (!compact(node.data) || node.parentElement.closest('sup,sub,ruby rt,script,style')) continue;
      const style = getComputedStyle(node.parentElement);
      if (style.visibility !== 'visible' || !px(style.fontSize)) continue;
      range.selectNodeContents(node);
      const rects = Array.from(range.getClientRects()).filter(r => r.width > 0 && r.height > 0);
      if (!rects.length) continue;
      text += node.data;
      trailing = 0;
      runs.push(style);
      elements.push(node.parentElement);
      for (const rect of rects) {
        if (rect.top + rect.height/2 > lastBottom) lines++;
        lastBottom = Math.max(lastBottom,rect.bottom);
      }
    }
    return { runs, elements, lines, text, leading, trailing:Math.max(0,trailing-1) };
  }

  // One item per rule and paragraph, even if multiple inline runs are wrong.
  function issue(row,label,kind,targets=[row.start],count) {
    row.issues.push(label);
    row.repairs.push(kind ? {kind,targets:[...new Set(targets)],count} : null);
  }
  const offset = el => Number(el.dataset.ebSource);
  function spacing(el,root,row) {
    // A one-paragraph section may be where the original editor put its margins.
    const margins = {marginTop:[],marginBottom:[]};
    for (let node = el; node !== root; node = node.parentElement) {
      const css = getComputedStyle(node);
      for (const prop of Object.keys(margins)) {
        if (px(css[prop])) margins[prop].push({value:css[prop],start:offset(node)});
      }
      if (node.parentElement === root || node.parentElement.children.length !== 1 ||
          !node.parentElement.matches('div,section')) break;
    }
    for (const [name,prop,kind] of [['段前距','marginTop','before'],['段后距','marginBottom','after']]) {
      const items = margins[prop];
      if (items.length) issue(row,name+' '+items.map(m=>m.value).join('、')+' → 0',kind,items.map(m=>m.start));
    }
  }
  function inspectText(row,css,info) {
    const { runs,elements,lines,text } = info;
    const size = row.role === 'caption' ? 14 : 16;
    const wrong = [...new Set(runs.map(s => px(s.fontSize)).filter(n => different(n,size)))];
    if (wrong.length) {
      const targets = elements.filter((_,i)=>different(px(runs[i].fontSize),size)).map(offset);
      // A larger block font also sets a minimum line box for nested leaf spans.
      if (targets.length === runs.length && different(px(css.fontSize),size)) targets.push(row.start);
      issue(row,'字号 ' + wrong.join('、') + 'px → ' + size + 'px','size',targets);
    }
    const styles = [css,...runs], starts = [row.start,...elements.map(offset)];
    const bad = styles.map((s,i)=>i).filter(i=>styles[i].lineHeight === 'normal' ||
      different(px(styles[i].lineHeight),px(styles[i].fontSize)*1.75));
    if (bad.length) {
      const style = styles[bad[0]];
      const value = style.lineHeight === 'normal' ? '自动' : Number((px(style.lineHeight)/px(style.fontSize)).toFixed(2));
      issue(row,'行距 ' + value + ' → 1.75','line',bad.map(i=>starts[i]));
    }
    if (px(css.textIndent)) issue(row,'首行缩进 ' + css.textIndent + ' → 0','indent');
    if (/^[\r\n\t ]*(?:\u3000|\u00a0{2,})/.test(text)) issue(row,'段首有手动缩进空格');
    const wanted = alignment(row.role,lines);
    if (css.textAlign !== wanted) {
      const prefix = row.role === 'body' ? '' : lines + ' 行，';
      issue(row,prefix + (wanted === 'center' ? '应居中' : '应两端对齐'),'align');
    }
    if (row.role === 'caption' && runs.some(s => !gray(s.color))) {
      const targets = elements.filter((_,i)=>!gray(runs[i].color));
      issue(row,'图注应使用灰色，如 #888',targets.some(n=>n.closest('a')) ? null : 'color',targets.map(offset));
    }
  }

  function centered(img,block) {
    const css = getComputedStyle(block);
    const rect = img.getBoundingClientRect();
    if (rect.width) {
      const container = block.getBoundingClientRect();
      const middle = container.left + container.right + px(css.paddingLeft) - px(css.paddingRight);
      return Math.abs(rect.left + rect.right - middle) <= 4;
    }
    return css.textAlign === 'center' || (getComputedStyle(img).display === 'block' &&
      img.style.marginLeft === 'auto' && img.style.marginRight === 'auto');
  }

  function inspect(root,end,overrides) {
    const rows = [];
    let previous = '', blanks = 0, skipped = 0, firstSpacer;
    const boundary = () => { previous = ''; blanks = 0; firstSpacer = null; };
    function visit(el) {
      const start = Number(el.dataset.ebSource);
      if (start >= end || el.hidden || getComputedStyle(el).display === 'none') return;
      if (el.matches(special)) {
        if (!el.matches('hr,mp-style-type')) skipped++;
        boundary();
        return;
      }
      const children = Array.from(el.children);
      const css = getComputedStyle(el);
      if (el.matches('section,div') && (css.overflowX === 'auto' || css.overflowX === 'scroll') && el.querySelector('img')) {
        skipped++;
        boundary();
        previous = 'gallery';
        return;
      }
      if (el === root || children.some(child => child.matches(blocks+','+special))) {
        for (const child of children) {
          if (child.matches('br') && child.getClientRects().length) blanks++;
          else if (child.matches(blocks+',img,'+special)) visit(child);
        }
        return;
      }
      if (!Number.isInteger(start) || !el.getClientRects().length || css.visibility !== 'visible') return;
      const images = el.matches('img') ? [el] : Array.from(el.querySelectorAll('img')).filter(img => img.getClientRects().length || img.hasAttribute('data-offline'));
      const info = textInfo(el);
      if (!images.length && !info.runs.length) {
        if (el.offsetHeight && css.lineHeight !== '0px' && !el.querySelector('mp-style-type')) {
          if (!blanks && el.matches('p,section,div') && el.querySelector('br')) firstSpacer = el;
          blanks += Math.max(1,info.leading);
        }
        return;
      }
      if (images.length > 1 || (images.length && info.runs.length)) {
        skipped++;
        boundary();
        return;
      }
      const text = info.text.trim().replace(/\s+/g,' ');
      if (text) blanks += info.leading;
      const inferred = images.length ? 'image' : infer(el,info.runs,text,previous,blanks);
      const role = overrides.get(start) || inferred.replace('?','');
      const row = {
        role, start, end:Number(el.dataset.ebEnd), image:!!images.length,
        uncertain:inferred.endsWith('?') && !overrides.has(start),
        text:text || images[0]?.alt || '独立图片', lines:info.lines, issues:[], repairs:[],
        manual:!!el.querySelector('svg,video,audio,iframe,object,mp-style-type,[contenteditable],canvas') ||
          Array.from(el.querySelectorAll('*')).some(n=>n.localName.includes('-'))
      };
      if (role !== 'skip') {
        const missing = gap(previous,role,blanks);
        if (missing) issue(row,missing,'gap',[],blanks);
        // Some templates style the blank paragraph itself with a second margin.
        if (firstSpacer && previous && previous !== 'skip' && previous !== 'gallery') {
          const spacer = getComputedStyle(firstSpacer);
          for (const [name,prop,kind] of [['段前距','marginTop','blankBefore'],['段后距','marginBottom','blankAfter']]) {
            if (px(spacer[prop])) issue(row,'段间空行的'+name+' '+spacer[prop]+' → 0',kind,[offset(firstSpacer)],blanks);
          }
        }
        spacing(el,root,row);
        if (role === 'image') {
          const img = images[0];
          if (!centered(img,el === img ? el.parentElement : el)) {
            const block = el === img || getComputedStyle(img).display === 'block';
            const safe = getComputedStyle(img).float === 'none' && !img.closest('a') &&
              (!block || el === img || img.parentElement === el || getComputedStyle(img.parentElement).display === 'inline');
            issue(row,'图片应居中',safe ? (block?'imageBlock':'image') : null,[offset(block?img:el)]);
          }
        } else inspectText(row,css,info);
      }
      rows.push(row);
      firstSpacer = null;
      previous = role;
      blanks = info.trailing;
    }
    visit(root);
    return { rows, skipped };
  }
  const api = { inspect, gray, alignment, gap, labels };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else window.ErbanReprint = api;
})();
