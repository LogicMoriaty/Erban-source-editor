(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const u = node ? require('./editor-utils.js') : root.ErbanEditorUtils;
  const esc = u.escapeHTML;
  const clamp = (value,base,lo,hi) => value !== '' && Number.isFinite(+value) ? Math.max(lo,Math.min(hi,+value)) : base;
  const hex = (s,base) => /^#[\da-f]{6}$/i.test(s) ? s : base;
  const round = n => Math.round(n*100)/100;
  const fonts = {
    system:'-apple-system,BlinkMacSystemFont,Segoe UI,PingFang SC,Microsoft YaHei,Noto Sans CJK SC,sans-serif',
    serif:'Georgia,Songti SC,SimSun,Noto Serif CJK SC,serif',
    mono:'Consolas,Menlo,Liberation Mono,monospace'
  };
  function settings(o,formula) {
    return {
      size:clamp(o.size,formula?18:14,10,formula?48:24),
      leading:clamp(o.leading,1.75,1,3),
      top:clamp(o.top,12,0,96),bottom:clamp(o.bottom,12,0,96),
      color:hex(o.color,formula?'#233447':'#425466'),
      bold:o.bold===true,align:['left','center','right','justify'].includes(o.align) ? o.align : formula?'center':'left'
    };
  }

  // Only math delimiters are interpreted. Prose surrounding them is literal text.
  function parseMath(input,mode) {
    const text = input.replace(/\r\n?/g,'\n').trim()
      .replace(/^\x60{3}(?:math|latex|tex)\s*\n([\s\S]*?)\n\x60{3}\s*$/gim,(_,body)=>'$$'+body+'$$');
    if (!text) throw new Error('请输入公式或带公式的 Markdown 文本');
    if (text.length > 60000) throw new Error('文本较长，请分段导入（每次最多 6 万字符）');
    const tokens = [], pairs = {'$':'$','$$':'$$','\\(':'\\)','\\[':'\\]'};
    let i = 0, prose = '', count = 0;
    while (i < text.length) {
      if (text.startsWith('\\$',i)) { prose += '$'; i+=2; continue; }
      const two = text.slice(i,i+2);
      const open = pairs[two] ? two : text[i]==='$' ? '$' : null;
      if (!open) { prose += text[i++]; continue; }
      if (prose) tokens.push({text:prose});
      prose = '';
      const end = pairs[open], start = i+open.length;
      i = start;
      while (i < text.length && !text.startsWith(end,i)) {
        i += text[i] === '\\' ? 2 : 1;
      }
      if (i >= text.length) throw new Error('第 '+(count+1)+' 个公式缺少结束符 '+end+'，金额符号请写成 \\$');
      const tex = text.slice(start,i).trim();
      if (!tex) throw new Error('第 '+(count+1)+' 个公式为空');
      tokens.push({tex,display:open==='$$'||open==='\\['});
      count++;
      i += end.length;
    }
    if (!count) tokens.push({tex:text,display:true});
    else if (prose) tokens.push({text:prose});
    if (count>60) throw new Error('每次最多处理 60 个公式，请分批导入');
    if (mode==='display'||mode==='inline') {
      for (const token of tokens) if (token.tex) token.display = mode==='display';
    }
    return tokens;
  }

  function equation(token,o,s) {
    const {tex,display} = token;
    if (tex.length>4096) throw new Error('单个公式过长，请拆分后导入');
    if (/\\(?:href|url|require|includegraphics|class|style|cssId|def|let|newcommand|renewcommand|loop|html\w*|unicode|label|ref|tag)\b/i.test(tex)) {
      throw new Error('不支持外部资源、标签或自定义命令');
    }
    const face = {roman:'mathrm',sans:'mathsf',mono:'mathtt'}[o.font];
    const expression = face ? '\\'+face+'{'+tex+'}' : tex;
    const svg = root.ErbanTeX(expression,display);
    const view = svg.match(/viewBox="([-\d. e+]+)"/i);
    if (!view || /<(?!\/?(?:svg|g|path|rect|text|line|polygon|polyline|ellipse|circle)\b)|\s(?:\w*:)?(?:on\w+|href|src)\s*=|url\s*\(|data-mml-node="merror"/i.test(svg)) {
      throw new Error('无法生成独立的矢量公式，请检查语法');
    }
    const [,y,w,h] = view[1].split(/\s+/).map(Number);
    const width = round(w*s.size/1000), height = round(h*s.size/1000);
    if (!(width>0 && width<10000 && height>0 && height<2400)) throw new Error('公式尺寸异常，请检查输入');
    const baseline = display ? 'middle' : round(-(y+h)*s.size/1000)+'px';
    const paths = svg.slice(svg.indexOf('>')+1,svg.lastIndexOf('</svg>'))
      .replace(/ data-(?:mml-node|c|mjx-[\w-]+)="[^"]*"/g,'')
      .replace(/currentColor/g,s.color)
      .replace('stroke-width="0"','stroke-width="'+(s.bold?'27':'0')+'"');
    const drawing = '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+esc(tex)+'" viewBox="'+view[1]+
      '" width="'+width+'" height="'+height+'" style="display:inline-block;vertical-align:'+baseline+';width:'+width+
      'px;height:'+height+'px;color:'+s.color+'">'+paths+'</svg>';
    const base = 'font-size:'+s.size+'px;line-height:'+s.leading+';color:'+s.color+';';
    const tag=' data-eb-kind="math" data-eb-font="'+(face?o.font:'tex')+'"';
    if (!display) return '<span'+tag+' style="'+base+'display:inline;padding:0 2px">'+drawing+'</span>';
    const box = o.box ? 'padding:10px 12px;background:#f4f7fa;border-radius:8px;' : '';
    return '<section'+tag+' style="'+base+'margin:'+s.top+'px 0 '+s.bottom+'px;text-align:'+s.align+
      ';overflow-x:auto;max-width:100%;'+box+'"><span style="display:inline-block;width:'+width+'px">'+drawing+'</span></section>';
  }
  function math(input,o={}) {
    const s = settings(o,true), tokens = parseMath(input,o.mode);
    const block = tokens.some(t=>t.display || t.text?.includes('\n'));
    let inline = 0, display = 0, line = '', html = '';
    function flush() {
      if (line.trim()) html += block ? '<p style="margin:0;line-height:'+s.leading+'">'+line+'</p>' : line;
      line = '';
    }
    for (const token of tokens) {
      if (token.tex) {
        let drawing;
        try { drawing = equation(token,o,s); }
        catch (err) { throw new Error('公式 '+(inline+display+1)+' · '+err.message); }
        if (token.display) { flush(); html += drawing; display++; }
        else { line += drawing; inline++; }
      } else {
        token.text.split('\n').forEach((text,i)=>{ if (i) flush(); line += esc(text); });
      }
      if (html.length+line.length>1600000) throw new Error('生成内容过大，请分批插入');
    }
    flush();
    return {html,inline,display,block};
  }

  const themes = {
    jade: {accent:'#087665',paper:'#f2f8f6',line:'#cde6df',font:'system'},
    paper:{accent:'#344961',paper:'#ffffff',line:'#cbd5e1',font:'serif'},
    indigo:{accent:'#5555b4',paper:'#f5f5fc',line:'#dcdcf5',font:'system'},
    amber:{accent:'#a35424',paper:'#fff8ee',line:'#efdbc4',font:'serif'}
  };
  const marker = /^\s*(?:\[\s*\d{1,4}\s*\]|【\d{1,4}】|[（(]\d{1,4}[）)]|\d{1,3}[.．、)](?!\d)|[-*•]\s+)\s*/;
  function entries(input) {
    if (input.length>120000) throw new Error('参考文献超过 12 万字符，请分批导入');
    const lines = input.replace(/\r\n?/g,'\n').trim().split('\n');
    const numbered = lines.filter(line=>marker.test(line)).length>1;
    const result = [];
    let separated = true;
    for (const line of lines) {
      if (!line.trim()) { separated = true; continue; }
      if (!separated && !marker.test(line) && (numbered || /^\s+/.test(line))) result[result.length-1] += ' '+line.trim();
      else {
        const entry = line.replace(marker,'').trim();
        if (entry) result.push(entry);
      }
      separated = !result.length;
    }
    if (!result.length) throw new Error('请粘贴参考文献，每条一行');
    if (result.length>500) throw new Error('每次最多导入 500 条参考文献');
    return result;
  }
  function links(text,accent) {
    const pattern = /\[([^\]\n]+)\]\((https?:\/\/[^\s<>"')]+)\)|https?:\/\/[^\s<>"'，。；、）]+|(?:doi:\s*)?10\.\d{4,9}\/[-._;()/:a-z0-9]+/gi;
    let out = '', last = 0;
    for (const match of text.matchAll(pattern)) {
      const label = match[1] || match[0].replace(/[.,;:]+$/,'');
      let url = match[2] || label;
      if (!/^https?:/i.test(url)) url = 'https://doi.org/'+url.replace(/^doi:\s*/i,'');
      out += esc(text.slice(last,match.index));
      try {
        const parsed = new URL(url);
        if (!['http:','https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw Error();
        out += '<a href="'+esc(url)+'" style="color:'+accent+';text-decoration:underline;word-break:break-all">'+esc(label)+'</a>';
      } catch { out += esc(match[1] ? match[0] : label); }
      last = match.index+(match[1] ? match[0].length : label.length);
    }
    return out+esc(text.slice(last));
  }
  function references(input,o={}) {
    const list = entries(input), s = settings(o,false);
    const theme = Object.hasOwn(themes,o.theme) ? o.theme : 'jade';
    const t = themes[theme], accent = hex(o.accent,t.accent);
    const font = Object.hasOwn(fonts,o.font) ? fonts[o.font] : fonts[t.font];
    const height = clamp(o.height,220,80,800), gap = clamp(o.gap,10,0,40);
    const title = esc((o.title===undefined ? '参考文献' : o.title).trim().slice(0,80));
    const paper = theme==='paper', indigo = theme==='indigo', amber = theme==='amber';
    const side = paper ? 'border-top:2px solid '+accent+';border-bottom:1px solid '+accent+';' :
      'border-radius:12px;'+(indigo?'border:1px solid '+t.line+';':'');
    const badge = 'font:600 12px/20px Arial,sans-serif;letter-spacing:.5px;';
    let html = '<section data-eb-kind="references" data-eb-theme="'+theme+'" data-eb-gap="'+gap+
      '" data-eb-accent="'+accent+'" style="box-sizing:border-box;max-width:100%;margin:'+s.top+'px 0 '+s.bottom+
      'px;padding:15px '+(paper?'4':'16')+'px;background:'+t.paper+';'+side+'font-family:'+font+';color:'+s.color+'">';
    if (title) {
      const head = paper ? 'letter-spacing:2px;' : amber ? 'border-left:3px solid '+accent+';padding-left:9px;' :
        indigo ? 'background:'+accent+';color:white;padding:4px 10px;border-radius:6px;' : 'letter-spacing:1px;';
      html += '<section style="line-height:24px;margin:0 0 12px;text-align:left;font-size:16px;color:'+accent+'">'+
        '<span style="float:right;'+badge+'">'+String(list.length).padStart(2,'0')+' 条</span>'+
        '<strong style="'+head+'">'+title+'</strong></section>';
    }
    const scrolling = o.scroll!==false;
    const scrollStyle = scrolling ? 'max-height:'+height+'px;overflow-y:auto;-webkit-overflow-scrolling:touch;' : '';
    html += '<section style="'+scrollStyle+'overflow-wrap:anywhere;word-break:break-word;padding-right:4px">';
    list.forEach((item,i)=>{
      let num = o.number==='none' ? '' : o.number==='brackets' ? '['+(i+1)+']' : o.number==='plain' ? (i+1)+'.' : String(i+1).padStart(2,'0');
      const indent = num ? Math.max(32,(num.length+1)*7+(indigo?10:0))+'px' : '0';
      const separator = (i && !paper && gap>=6) ? 'border-top:1px '+(amber?'dashed':'solid')+' '+t.line+';' : '';
      html += '<section style="margin:0;padding:'+(i?gap/2:0)+'px 0 '+(i===list.length-1?0:gap/2)+'px '+indent+
        ';font-size:'+s.size+'px;line-height:'+s.leading+';text-align:'+s.align+';font-weight:'+(s.bold?'700':'400')+';'+separator+'">';
      if (num) {
        const label = indigo ? '<span style="display:inline-block;min-width:22px;padding:0 3px;border-radius:5px;text-align:center;background:'+accent+';color:white">'+num+'</span>' : num;
        html += '<span style="display:inline-block;vertical-align:baseline;min-width:'+indent+';margin-left:-'+indent+
          ';text-align:left;color:'+accent+';'+badge+'">'+label+'</span>';
      }
      html += links(item,accent)+'</section>';
    });
    html += '</section>';
    if (scrolling && o.hint!==false) html += '<section style="margin-top:12px;text-align:center;letter-spacing:1px;color:'+accent+';font-size:12px;line-height:1.5">↕ 上下滑动查看文献</section>';
    return {html:html+'</section>',block:true,count:list.length};
  }
  function lostFormatting(expected,actual) {
    const lost = [];
    const fewer = regex => (expected.match(regex)||[]).length > (actual.match(regex)||[]).length;
    if (expected.includes('data-eb-kind="math"') && (fewer(/<svg\b/gi) || fewer(/<path\b/gi))) lost.push('公式图形');
    if (expected.includes('data-eb-kind="references"') &&
        (fewer(/overflow-y\s*:\s*(?:auto|scroll)/gi) || fewer(/max-height\s*:/gi))) lost.push('文献滚动样式');
    return lost.join('和');
  }
  const api = {math,references,entries,themes,lostFormatting};
  if (node) module.exports = api;
  else root.ErbanCompose = api;
})(globalThis);
