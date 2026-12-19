// Colors are a local toolbar preference. Only a confirmed choice is written
// to the article, even if the native picker fires multiple input events.
(function () {
  'use strict';
  const key='erban.highlighter';
  const fmt=window.ErbanFormat;
  const presets=[
    ['浅黄',fmt.defaultColor],['杏橙','#ffdbb4'],['樱粉','#ffcdd6'],
    ['浅紫','#e2d5ff'],['天蓝','#c7e5ff'],['薄荷','#bcf0da'],
    ['明黄','#ffda57'],['橙色','#ffb36b'],['珊瑚','#ff929c'],
    ['紫藤','#c0a4ff'],['湖蓝','#82c4fa'],['青绿','#73dfbb']
  ];

  window.createErbanHighlighter=function(row,pen,trigger,locked,onApply) {
    let color=fmt.defaultColor, revision=0, target=null;
    const box=document.createElement('div');
    box.id='erban-ink';
    box.className='et-ink-panel';
    box.hidden=true;
    box.setAttribute('role','dialog');
    box.setAttribute('aria-label','荧光笔颜色');
    if (box.showPopover) box.popover='manual';
    box.innerHTML=[
      '<div class="et-ink-header"><strong>荧光笔颜色</strong>',
      '<button type="button" class="et-no-ink"><i aria-hidden="true"></i>移除高亮</button></div>',
      '<div class="et-swatches" role="group" aria-label="预设颜色"></div>',
      '<div class="et-custom"><input type="color" aria-label="自定义颜色" title="打开取色器">',
      '<input type="text" spellcheck="false" maxlength="7" autocomplete="off" aria-label="十六进制色值" placeholder="#RRGGBB">',
      '<button type="button" class="et-apply-ink">应用</button></div>'
    ].join('');
    row.append(box);
    window.ErbanTheme.mount(box);
    trigger.setAttribute('aria-haspopup','dialog');
    trigger.setAttribute('aria-expanded','false');
    trigger.setAttribute('aria-controls',box.id);
    const grid=box.querySelector('.et-swatches');
    const custom=box.querySelector('[type=color]'), hex=box.querySelector('[type=text]');
    const apply=box.querySelector('.et-apply-ink'), remove=box.querySelector('.et-no-ink');
    for (const [name,value] of presets) {
      const button=document.createElement('button');
      button.type='button';
      button.dataset.ink=value;
      button.setAttribute('aria-label',name);
      button.title=name+' '+value.toUpperCase();
      button.style.setProperty('--swatch',value);
      button.onclick=()=>choose(value);
      grid.append(button);
    }
    function preview(value) {
      custom.value=value;
      hex.value=value.toUpperCase();
      hex.setAttribute('aria-invalid','false');
      apply.disabled=false;
      for (const swatch of grid.children) swatch.setAttribute('aria-pressed',String(swatch.dataset.ink===value));
    }
    function setColor(value) {
      color=fmt.validColor(value)?value.toLowerCase():fmt.defaultColor;
      row.style.setProperty('--et-ink',color);
      const name=presets.find(pair=>pair[1]===color)?.[0] || '自定义';
      pen.title='荧光笔 · '+name+' '+color.toUpperCase();
      if (box.hidden) preview(color);
    }
    function close(returnFocus=false) {
      if (box.hidden) return;
      const prior=target;
      target=null;
      if (box.hidePopover && box.matches(':popover-open')) box.hidePopover();
      box.hidden=true;
      trigger.setAttribute('aria-expanded','false');
      if (returnFocus) {
        if (prior?.body.isConnected && prior.body.innerHTML===prior.initial) fmt.reselect(prior.body,prior.selection);
        else trigger.focus({preventScroll:true});
      }
    }
    function choose(value) {
      if (locked() || box.hidden || (value!==null && !fmt.validColor(value))) return;
      const prior=target;
      close();
      if (value) {
        revision++;
        setColor(value);
        try { chrome.storage.local.set({[key]:color}).catch(()=>{}); } catch { /* current tab only */ }
      }
      if (prior) onApply(prior,value);
      else trigger.focus({preventScroll:true});
    }
    function toggle(body,selection) {
      if (!box.hidden) return close(true);
      target=body?.isConnected && selection?.text?.trim() ?
        {body,selection,initial:body.innerHTML,key:window.ErbanLibrary.historyKey()}:null;
      remove.disabled=!target;
      apply.textContent=target?'应用':'设为笔色';
      preview(color);
      box.hidden=false;
      box.showPopover?.();
      trigger.setAttribute('aria-expanded','true');
      const rect=trigger.getBoundingClientRect();
      const left=Math.max(8,Math.min(innerWidth-box.offsetWidth-8,rect.right-box.offsetWidth/2));
      const top=rect.bottom+box.offsetHeight+8>innerHeight?Math.max(8,rect.top-box.offsetHeight-6):rect.bottom+6;
      box.style.left=Math.round(left)+'px';
      box.style.top=Math.round(top)+'px';
      (grid.querySelector('[aria-pressed="true"]') || custom).focus({preventScroll:true});
    }
    hex.oninput=()=>{
      const value=hex.value.trim().replace(/^#?/,'#').toLowerCase();
      const valid=fmt.validColor(value);
      hex.setAttribute('aria-invalid',String(!valid));
      apply.disabled=!valid;
      if (valid) custom.value=value;
      for (const swatch of grid.children) swatch.setAttribute('aria-pressed',String(swatch.dataset.ink===value));
    };
    hex.onfocus=()=>hex.select();
    custom.oninput=()=>preview(custom.value);
    apply.onclick=()=>{if (!apply.disabled) choose(custom.value);};
    remove.onclick=()=>choose(null);
    box.onkeydown=e=>{
      e.stopPropagation();
      if (e.key==='Escape') { e.preventDefault(); close(true); }
      if (e.key==='Enter' && e.target===hex) { e.preventDefault(); apply.click(); }
      const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-6,ArrowDown:6}[e.key];
      if (step && e.target.dataset.ink) {
        e.preventDefault();
        const i=Array.from(grid.children).indexOf(e.target);
        grid.children[(i+step+presets.length)%presets.length].focus({preventScroll:true});
      }
    };
    box.onclick=e=>e.stopPropagation();
    window.addEventListener('resize',()=>close());
    window.addEventListener('scroll',e=>{if (!box.contains(e.target)) close();},true);
    setColor(color);
    async function restoreColor() {
      const stamp=revision;
      try {
        chrome.storage.onChanged?.addListener((changes,area)=>{
          if (area==='local' && changes[key]) { revision++; setColor(changes[key].newValue); }
        });
        const saved=await chrome.storage.local.get(key);
        if (revision===stamp) setColor(saved[key]);
      } catch { /* Extension storage may be unavailable. */ }
    }
    restoreColor();
    return {box,trigger,toggle,close,current:()=>color};
  };
})();
