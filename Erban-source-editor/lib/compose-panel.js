(function () {
  'use strict';
  const engine = window.ErbanCompose;
  const samples = {
    mixed:'由质能关系 $E=mc^2$ 可知，质量与能量可以相互转化。\n$$E^2=(pc)^2+(mc^2)^2$$\n当动量 $p=0$ 时，上式就回到了静止能量公式。',
    fraction:'\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
    integral:'\\int_{-\\infty}^{+\\infty} e^{-x^2}\\,\\mathrm{d}x = \\sqrt{\\pi}',
    matrix:'\\begin{pmatrix} \\cos\\theta & -\\sin\\theta \\\\ \\sin\\theta & \\cos\\theta \\end{pmatrix}',
    references:[
      'A. Einstein. Ist die Trägheit eines Körpers von seinem Energieinhalt abhängig? Annalen der Physik, 1905.',
      'R. P. Feynman, R. B. Leighton, M. Sands. The Feynman Lectures on Physics, Vol. I.',
      'A. P. French. Special Relativity. W. W. Norton, 1968.',
      'E. F. Taylor, J. A. Wheeler. Spacetime Physics. W. H. Freeman, 1992.',
      'D. J. Griffiths. Introduction to Electrodynamics. Cambridge University Press.',
      'W. Rindler. Introduction to Special Relativity. Oxford University Press.'
    ].map((text,i)=>'['+(i+1)+'] '+text).join('\n')
  };
  const field = (id,label,control) => '<label><span>'+label+'</span>'+control.replace(' ',' id="ec-'+id+'" ')+'</label>';
  const number = (id,label,value,min,max,step=1) => field(id,label,'<input type="number" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'">');
  const select = (id,label,options) => field(id,label,'<select aria-label="'+label+'">'+options.map(item=>'<option value="'+item[0]+'">'+item[1]+'</option>').join('')+'</select>');
  const color = (id,label,value) => field(id,label,'<input type="color" value="'+value+'">');
  const toggle = (id,label,checked=false) => '<label class="ec-toggle"><input type="checkbox" id="ec-'+id+'"'+(checked?' checked':'')+'>'+label+'</label>';
  function typography(math) {
    const p = math?'m-':'r-';
    return '<div class="ec-grid">'+select(p+'font','字体',math ?
      [['tex','TeX 数学体'],['roman','罗马正体'],['sans','无衬线'],['mono','等宽体']] :
      [['system','系统黑体'],['serif','宋体 / 衬线'],['mono','等宽体']])+
      number(p+'size','字号 px',math?18:14,10,math?48:24)+color(p+'color','文字颜色',math?'#233447':'#425466')+
      number(p+'leading','行距',1.75,1,3,0.05)+number(p+'top','上间距 px',12,0,96)+number(p+'bottom','下间距 px',12,0,96)+
      select(p+'align','对齐',math?[['center','居中'],['left','靠左'],['right','靠右']]:[['left','靠左'],['justify','两端对齐'],['center','居中']])+
      toggle(p+'bold','加粗')+(math?toggle('box','浅色底框'):color('accent','主题色','#087665'))+'</div>';
  }
  function entry(key,label,hint,accept) {
    return '<div class="ec-heading"><strong>'+label+'</strong><button data-file="'+key+'">'+window.ErbanUI.icon('import')+
      '导入文件</button><input hidden type="file" id="ec-'+key+'-file" accept="'+accept+'"></div>'+
      '<textarea id="ec-'+key+'" aria-label="'+label+'" placeholder="'+hint+'" spellcheck="false"></textarea>';
  }
  window.createErbanComposer = function (panel,{preview,hint,confirm,visible,selection}) {
    const host = document.createElement('div');
    host.id='eb-compose';
    host.hidden=true;
    host.innerHTML = [
      '<div id="ec-math">',
      '<div class="ec-modes" role="group" aria-label="公式类型"><button data-mode-math="auto">自动识别</button><button data-mode-math="inline">行内公式</button><button data-mode-math="display">行间公式</button></div>',
      entry('formula','LaTeX / Markdown','输入 E=mc^2，或粘贴包含 $…$ 和 $$…$$ 的文字','.md,.markdown,.tex,.txt'),
      '<div class="ec-chips"><span>示例</span><button data-example="mixed">混排</button><button data-example="fraction">分式</button><button data-example="integral">积分</button><button data-example="matrix">矩阵</button><button id="ec-png" hidden title="导出当前单个公式的透明图片">下载 PNG</button></div>',
      '<p class="eb-hint" id="ec-guide"></p>',
      typography(true),'</div>',
      '<div id="ec-refs">',
      entry('list','参考文献列表','每条一行，支持 [1]、1. 等编号及链接','.txt,.md,.markdown'),
      '<div class="ec-chips"><button data-example="references">载入示例</button><span id="ec-total"></span></div>',
      '<div class="ec-styles" role="group" aria-label="文献样式">',
      ...[['jade','松石'],['paper','期刊'],['indigo','靛蓝'],['amber','暖笺']].map(([key,name])=>{
        const t=engine.themes[key];
        return '<button data-paper="'+key+'"><i style="--paper:'+t.paper+';--ink:'+t.accent+'"><b></b></i>'+name+'</button>';
      }),
      '</div><div class="ec-grid"><label class="ec-wide"><span>标题</span><input id="ec-title" value="参考文献" maxlength="80"></label>',
      number('height','限高 px',220,80,800,10),
      select('number','序号',[['digits','01 · 02'],['brackets','[1] · [2]'],['plain','1. · 2.'],['none','不显示']]),
      number('gap','条目间距 px',10,0,40),toggle('scroll','滚动',true),'</div>',
      '<details id="ec-more"><summary>字体、颜色与间距</summary>',typography(false),toggle('hint','显示滑动提示',true),'</details></div>',
      '<div class="ec-position"><label for="ec-position">插入位置</label><select id="ec-position"></select></div>'
    ].join('');
    panel.querySelector('#eb-check').before(host);
    const $ = id=>host.querySelector('#ec-'+id);
    let math, a, timer, revision=0, mode='auto', theme='jade', lastPosition, direct, edit;
    function buttons() {
      for (const button of host.querySelectorAll('[data-mode-math]')) button.setAttribute('aria-pressed',String(button.dataset.modeMath===mode));
      for (const button of host.querySelectorAll('[data-paper]')) button.setAttribute('aria-pressed',String(button.dataset.paper===theme));
      $('guide').textContent = mode==='auto' ? '$…$、\\(…\\) 为行内，$$…$$、\\[…\\] 为行间。裸公式单独成行。' :
        mode==='inline' ? '行内公式跟随正文基线。对齐、底框和上下间距仅用于行间公式。' : '每个公式独立成行，长公式可横向滑动。';
      for (const id of ['box','m-top','m-bottom','m-align']) $(id).disabled = mode==='inline';
      $('height').disabled = $('hint').disabled = !$('scroll').checked;
    }
    function options() {
      const o = {mode,theme};
      const prefix = math?'m-':'r-';
      for (const key of ['font','size','color','leading','top','bottom','align','bold','box','title','number','accent','height','gap','scroll','hint']) {
        const el = $(prefix+key) || $(key);
        if (el.disabled) continue;
        if (el.type==='number' && (!el.value || !el.validity.valid)) throw new Error(el.parentElement.firstChild.textContent+' 请输入 '+el.min+' 到 '+el.max+' 之间的有效数值');
        o[key] = el.type==='checkbox'?el.checked:el.value;
      }
      return o;
    }
    function input() { return math?$('formula'):$('list'); }
    function build(value) { return (math ? engine.math : engine.references)(value,options()); }
    function positions(piece) {
      const where = $('position');
      where.parentElement.hidden=!!edit;
      if (edit) return;
      const positions = [];
      if (a?.inline && (direct || !piece.block)) {
        if (a.text && (!direct || math)) positions.push(['replace','替换选中文字']);
        positions.push(['cursor',a.text?'选区前':'光标处']);
        if (a.text && direct && !math) positions.push(['replace','替换选中文字']);
      }
      if (direct && !positions.length && !a?.block?.blank) positions.push(['','未定位，请选择插入位置']);
      if (a?.block) positions.push(['after',a.block.blank?'当前空段处':'当前段落后']);
      positions.push(['end','正文末尾 · 结尾模板前']);
      where.replaceChildren(...positions.map(([value,label])=>new Option(label,value)));
      if (positions.some(([key])=>key===lastPosition)) where.value = lastPosition;
    }
    function draw() {
      clearTimeout(timer);
      if (host.hidden || !visible()) return;
      confirm.disabled = true;
      $('png').hidden = true;
      buttons();
      const example = !input().value.trim();
      confirm.textContent = (edit?'更新':'插入')+(math?'公式':'文献');
      try {
        const piece = build(example ? samples[math?(mode==='auto'?'mixed':'integral'):'references'] : input().value);
        positions(piece);
        const count = math ? '行内 '+piece.inline+' 个 · 行间 '+piece.display+' 个' : '共 '+piece.count+' 条文献';
        $('total').textContent = example?'':count;
        const inline = math && !piece.block;
        const content = inline ? '<p style="font-size:16px;line-height:1.75;margin:0">'+
          '<span style="color:#8996a6">正文中的公式 </span>'+piece.html+'<span style="color:#8996a6"> 与文字在同一行。</span></p>' : piece.html;
        preview(content);
        $('png').hidden = !math || example || piece.inline+piece.display!==1;
        const missing=direct && !edit && !$('position').value;
        confirm.disabled = example || !!missing;
        const info=edit?'仅更新双击的组件':direct?'确认后直接写入微信正文':'先插入源码，点击「应用」后写入微信';
        hint(missing?'未定位到光标，请选择插入位置，或取消后在正文中点一下。':
          example?'当前为示例，输入内容或载入示例后即可插入。':count+' · '+info);
      } catch (err) {
        preview('');
        $('total').textContent='';
        hint(err.message,true);
      }
    }

    // Use the local, standalone drawing as a fallback for editors that filter SVG.
    $('png').onclick = async event=>{
      event.stopPropagation();
      try {
        const svg=panel.querySelector('#eb-result svg');
        const img=new Image();
        img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
        await img.decode();
        const scale=Math.min(4,8192/Math.max(img.naturalWidth,img.naturalHeight));
        const canvas=document.createElement('canvas');
        canvas.width=Math.ceil(img.naturalWidth*scale)+16;
        canvas.height=Math.ceil(img.naturalHeight*scale)+16;
        canvas.getContext('2d').drawImage(img,8,8,canvas.width-16,canvas.height-16);
        const link=document.createElement('a');
        link.download='贰伴-公式.png';
        link.href=canvas.toDataURL('image/png');
        link.click();
      } catch { hint('图片导出失败，请检查当前公式或浏览器的下载设置',true); }
    };
    host.oninput = e=>{
      if (e.target.type==='file' || e.target===$('position')) return;
      revision++;
      clearTimeout(timer);
      confirm.disabled=true;
      $('png').hidden=true;
      timer=setTimeout(draw,125);
    };
    $('position').onchange = ()=>{ lastPosition=$('position').value; draw(); };
    host.onclick = event=>{
      const button = event.target.closest('button');
      if (!button) return;
      const {file,example,paper,modeMath} = button.dataset;
      if (file) return $(file+'-file').click();
      revision++;
      if (example) {
        if (input().value.trim() && !window.confirm('用示例替换当前输入框中的内容？')) return;
        input().value = samples[example];
        if (example==='mixed') mode='auto';
      }
      if (modeMath) mode=modeMath;
      if (paper) {
        theme=paper;
        $('number').value = paper==='paper'?'brackets':paper==='amber'?'plain':'digits';
        $('accent').value=engine.themes[theme].accent;
        $('r-font').value=engine.themes[theme].font;
      }
      draw();
    };
    for (const id of ['formula','list']) {
      const fileInput = $(id+'-file');
      fileInput.onchange=async()=>{
        const file=fileInput.files[0];
        if (!file) return;
        fileInput.value='';
        const stamp=++revision;
        try {
          if (file.size>512*1024 || !/\.(txt|tex|md|markdown)$/i.test(file.name)) throw new Error('请选择不超过 512 KB 的文本文件');
          const text = await file.text();
          if (stamp!==revision || !visible()) return;
          if (!text.trim() || text.includes('\0')) throw new Error('文件为空或编码不兼容，请使用 UTF-8 文本');
          if ($(id).value.trim() && !window.confirm('用文件内容替换当前输入框？')) return;
          $(id).value = text;
          draw();
        } catch (err) { if (stamp===revision) hint(err.message,true); }
      };
    }
    function open(page) {
      revision++;
      clearTimeout(timer);
      host.hidden = page!=='math' && page!=='refs';
      if (host.hidden) return;
      math = page==='math';
      $('math').hidden = !math;
      $('refs').hidden = math;
      const selected = selection();
      direct=selected.direct;
      edit=selected.edit;
      a = selected.anchor;
      lastPosition = null;
      if (edit) {
        input().value=edit.value;
        mode=edit.options.mode || 'auto';
        theme=edit.options.theme || 'jade';
        for (const [key,value] of Object.entries(edit.options)) {
          if (value==null || value==='' || Number.isNaN(value) || key==='mode' || key==='theme') continue;
          const control=$((math?'m-':'r-')+key) || $(key);
          if (!control) continue;
          if (control.type==='checkbox') control.checked=!!value;
          else if (control.tagName!=='SELECT' || Array.from(control.options).some(opt=>opt.value===value)) control.value=value;
        }
      } else if (!input().value && selected.text && selected.text.length<=120000) {
        input().value=selected.text;
        if (math && a?.inline && !/\$\$|\\\[|\n/.test(selected.text)) mode='inline';
      }
      draw();
    }
    function insert(source) {
      if (host.hidden || confirm.disabled || !input().value.trim()) throw new Error('请先核对内容和预览');
      const piece=build(input().value);
      const ids=window.ErbanComponent.stamp(piece);
      const result=edit?window.ErbanComponent.replace(source,edit,piece):
        window.ErbanInsert.put(source,a,$('position').value,piece);
      return {...result,ids};
    }
    function reset() {
      revision++;
      clearTimeout(timer);
      $('formula').value=$('list').value='';
      mode='auto';
      a=direct=edit=null;
    }
    return {open,insert,reset};
  };
})();
