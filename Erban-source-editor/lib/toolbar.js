// A separate sibling of the platform's formatting row. No user text or HTML goes into this bar.
(function () {
  'use strict';
  const ui = window.ErbanUI;
  const insert = window.ErbanInsert;
  const candidates = [
    '#edui1_toolbarbox','.edui-editor-toolbarbox','#js_toolbar_0','.edui-editor-toolbarboxinner',
    '.editor_toolbar','.appmsg_editor_toolbar','.rich_media_editor_toolbar',
    '.edui-toolbar','.ProseMirror-menubar','.editor-toolbar','[role="toolbar"]'
  ];
  const excluded = '.wx-source-overlay,.wx-erban-actions,#erban-format-row,[contenteditable=true],.ProseMirror';
  function nativeRow() {
    for (const selector of candidates) {
      for (const el of document.querySelectorAll(selector)) {
        if (el.closest(excluded) || el.querySelector('[contenteditable=true],.ProseMirror,#erban-extra-tools')) continue;
        const box=el.getBoundingClientRect();
        if (box.width<160 || box.height<12 || box.height>155) continue;
        if (selector==='[role="toolbar"]' && !el.querySelector('[title*="加粗"],[aria-label*="加粗"],[class*="bold"]')) continue;
        return el;
      }
    }
    const bold = document.querySelector('[title^="加粗"],[aria-label^="加粗"],[data-command="bold"],.edui-for-bold');
    if (bold && !bold.closest(excluded)) {
      for (let p=bold.parentElement;p && p!==document.body;p=p.parentElement) {
        if (p.offsetHeight>105 || p.querySelector('.ProseMirror,[contenteditable=true]')) break;
        if (p.offsetWidth>260 && p.querySelector('[title*="斜体"],[aria-label*="斜体"],[class*="italic"],[data-command="italic"]')) return p;
      }
    }
    return null;
  }
  function start(open,toast,locked,verifyScript) {
    if (document.getElementById('erban-format-row')) return;
    const row = document.createElement('div');
    row.id = 'erban-format-row';
    row.setAttribute('role','toolbar');
    row.setAttribute('aria-label','贰伴扩展工具');
    const strip = document.createElement('div');
    strip.className='et-strip';
    row.append(strip);
    const symbolBox = document.createElement('div');
    symbolBox.className='et-symbols';
    symbolBox.hidden=true;
    row.append(symbolBox);
    let anchor, dock, saved, timer, queued=false, operation=0;
    function button(key,html,title,action,parent=strip) {
      const b = document.createElement('button');
      b.type='button';
      b.dataset.tool=key;
      b.title=title;
      b.setAttribute('aria-label',title);
      b.innerHTML=html;
      b.onclick = event=>{
        event.preventDefault();
        event.stopPropagation();
        if (locked()) return;
        if (key!=='symbols') hideSymbols();
        if (key!=='highlight-colors') ink.close();
        try { action(b); } finally { captured=null; }
      };
      parent.append(b);
      return b;
    }
    let pressing=false, captured;
    function remember(doc,keep=false) {
      if (locked() || pressing || !ink.box.hidden) return;
      const sel=doc.getSelection();
      const body=insert.bodyFor(sel?.anchorNode);
      if (body && sel.rangeCount && body.contains(sel.focusNode)) {
        const range=sel.getRangeAt(0);
        if (keep && range.collapsed && saved?.body===body && saved.text) return;
        saved={body,range:range.cloneRange(),text:range.toString()};
      } else if (!keep && sel?.anchorNode && doc===saved?.body.ownerDocument && !row.contains(sel.anchorNode)) {
        saved=null;
      }
    }
    function restore() {
      const prior=saved;
      if (!prior) return;
      const {body,range,text}=prior;
      if (!body.isConnected || !body.contains(range.commonAncestorContainer) || range.toString()!==text) return;
      const doc=body.ownerDocument;
      if (doc!==document && !doc.defaultView?.frameElement?.isConnected) return;
      body.focus({preventScroll:true});
      const sel=doc.getSelection();
      sel.removeAllRanges();
      sel.addRange(range.cloneRange());
      return body;
    }
    function setRange(doc,range) {
      const sel=doc.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
    function replaceScriptText(body,name,selection,text,stamp) {
      if (selection.text===text) return;
      const doc=body.ownerDocument;
      // Never replace multiple styled leaves with one run of unformatted text.
      if (selection.index!==selection.endIndex) return open(name,selection,null,body);
      const range=insert.textRange(body,selection);
      if (!range) return toast('info','请重新选择普通正文中的数字或运算符');
      const parent=range.startContainer.parentElement;
      if (parent.closest('sup,sub') || ['super','sub'].includes(doc.defaultView.getComputedStyle(parent).verticalAlign)) {
        return false;
      }
      const before=body.innerHTML;
      const updated=insert.convertedSelection(selection,text);
      setRange(doc,range);
      // Use the editor's ordinary input/undo path, even when it strips every
      // superscript and subscript tag from rich text.
      try { doc.execCommand('insertText',false,text); } catch { /* verify below */ }
      const after=insert.textRange(body,updated);
      if (after) {
        setRange(doc,after);
        remember(doc);
      }
      const active=()=>stamp===operation && !locked() && body.isConnected;
      setTimeout(()=>{
        if (!active()) return;
        if (body.innerHTML===before && insert.textRange(body,selection)) {
          open(name,selection,null,body);
        } else if (updated && insert.textRange(body,updated)) {
          verifyScript(selection,updated,active);
        }
      },220);
    }
    function command(name,value) {
      const stamp=++operation;
      document.querySelector('.eb-copy-script')?.closest('.wx-source-toast')?.remove();
      const body = restore();
      const doc=body?.ownerDocument;
      const mark = name==='superscript' || name==='subscript';
      const selection = (mark || name==='baseline') && (captured || (body && insert.capture(body)));
      const text = selection?.text && insert.scriptText(selection.text,name);
      if (!body || (name!=='insertText' && doc.getSelection().isCollapsed)) {
        if ((mark || text) && captured?.text && captured.length) return open(name,captured,null,body);
        toast('info',name==='insertText'?'请先把光标放进正文':'请先在文章正文中选中文字');
        return;
      }
      if (text && replaceScriptText(body,name,selection,text,stamp)!==false) return;
      const before = body.innerHTML;
      const fallback = ()=>{
        if (stamp!==operation || !body.isConnected || body.innerHTML!==before || locked()) return;
        if (mark && selection?.length && selection.text) open(name,selection,null,body);
        else toast('info','当前编辑器未保留这次操作，请核对选区或使用源码编辑');
      };
      try {
        if (name==='baseline') {
          if (doc.queryCommandState('superscript')) name='superscript';
          else if (doc.queryCommandState('subscript')) name='subscript';
          else return toast('info','选区中没有可还原的上下标');
        }
        // Use the browser's native undo transaction. Never mutate a ProseMirror tree by hand.
        doc.execCommand(name,false,value ?? null);
        setTimeout(fallback,180);
      } catch { fallback(); }
    }
    const fold = button('fold',ui.brand+ui.icon('down'),'收起扩展工具栏',btn=>{
      const small = row.classList.toggle('et-folded');
      btn.setAttribute('aria-expanded',String(!small));
      btn.title=small?'展开扩展工具栏':'收起扩展工具栏';
      btn.setAttribute('aria-label',btn.title);
    });
    fold.setAttribute('aria-expanded','true');
    const divide=()=>strip.insertAdjacentHTML('beforeend','<i class="et-divider"></i>');
    divide();
    button('sup','<b>x²</b><span>上标</span>','上标',()=>command('superscript'));
    button('sub','<b>x₂</b><span>下标</span>','下标',()=>command('subscript'));
    button('baseline','<b>x</b><span>还原</span>','还原上下标',()=>command('baseline'));
    function formatSelection(action) {
      const body=restore() || saved?.body;
      const selection=captured || (body && insert.capture(body));
      if (!body?.isConnected || !selection?.text?.trim()) return toast('info','请先在文章正文中选中文字');
      open(action,selection,action==='highlight'?ink.current():null,body);
    }
    const pen=button('highlight',ui.icon('pen')+'<span>荧光笔</span>','荧光笔',()=>formatSelection('highlight'));
    const chooseColor=button('highlight-colors',ui.icon('down'),'选择荧光笔颜色',()=>{
      const body=saved?.body;
      ink.toggle(body,captured || (body && insert.capture(body,saved.range)));
    });
    const ink=window.createErbanHighlighter(row,pen,chooseColor,locked,(prior,color)=>{
      const {body,selection,initial,key}=prior;
      if (!body.isConnected || body.innerHTML!==initial || window.ErbanLibrary.historyKey()!==key) {
        return toast('info','正文已变化，请重新选择要标记的文字');
      }
      open(color?'highlight':'unhighlight',selection,color,body);
    });
    button('clear',ui.icon('clean')+'<span>清格式</span>','清除选中文字的格式',()=>formatSelection('clear'));
    const symbols = button('symbols','<b>Ω</b><span>符号</span>'+ui.icon('down'),'常用符号',btn=>{
      if (!symbolBox.hidden) return hideSymbols();
      symbolBox.hidden=false;
      btn.setAttribute('aria-expanded','true');
      const rect = btn.getBoundingClientRect();
      const left = Math.max(8,Math.min(innerWidth-symbolBox.offsetWidth-8,rect.left-96));
      symbolBox.style.left=left+'px';
      symbolBox.style.top=(rect.bottom+symbolBox.offsetHeight+8>innerHeight ? Math.max(4,rect.top-symbolBox.offsetHeight-4) : rect.bottom+5)+'px';
    });
    symbols.setAttribute('aria-expanded','false');
    function hideSymbols() { symbolBox.hidden=true; symbols.setAttribute('aria-expanded','false'); }
    for (const ch of 'α β γ δ ε θ λ μ π ρ σ φ ω Δ Σ Ω × ÷ ± ≈ ≠ ≤ ≥ ∞ → ⇌ ℃ ° ‰ · — …'.split(' ')) {
      button('symbol',ch,'插入 '+ch,()=>command('insertText',ch),symbolBox);
    }
    divide();
    for (const [key,label] of [['math','数学公式'],['refs','参考文献'],['check','排版体检'],['code','源码编辑']]) {
      button(key,ui.icon(key)+'<span>'+label+'</span>',label,()=>{
        const body=restore();
        open(key,captured || (body?insert.capture(body):null),null,body);
      });
    }
    const docs=new WeakSet();
    function watchEditor(doc) {
      if (!doc || docs.has(doc)) return;
      docs.add(doc);
      for (const type of ['selectionchange','pointerup','keyup','input']) {
        doc.addEventListener(type,e=>{
          if (doc===document && row.contains(e.target)) return;
          remember(doc);
        },true);
      }
      doc.addEventListener('focusin',e=>{
        if (!ink.box.contains(e.target) && !ink.trigger.contains(e.target)) ink.close();
        if (!locked() && !row.contains(e.target) && !insert.bodyFor(e.target) && !e.target.matches?.(insert.frames)) saved=null;
      },true);
      doc.defaultView.addEventListener('pointerdown',e=>{
        operation++;
        pressing=false;
        captured=null;
        if (ink.box.contains(e.target)) return;
        if (!ink.trigger.contains(e.target)) ink.close();
        if (row.contains(e.target)) {
          const active=document.activeElement;
          const selected=active?.matches(insert.frames)?active.contentDocument:document;
          if (selected) remember(selected,true);
          const key=e.target.closest('button')?.dataset.tool;
          if (saved && ['math','refs','sup','sub','baseline','code','highlight','highlight-colors','clear'].includes(key) &&
              saved.range.toString()===saved.text && saved.body.isConnected) {
            captured=insert.capture(saved.body,saved.range);
          }
          pressing=true;
          e.preventDefault();
        } else {
          if (!locked()) saved=null;
          hideSymbols();
        }
      },true);
      doc.addEventListener('pointercancel',()=>{pressing=false;captured=null;},true);
      doc.addEventListener('keydown',()=>{operation++;captured=null;},true);
      doc.addEventListener('pointerup',()=>{pressing=false;},true);
      doc.addEventListener('dblclick',e=>{
        if (locked()) return;
        const body=insert.bodyFor(e.target);
        const part=body && window.ErbanComponent.fromClick(e.target,body);
        if (!part) return;
        e.preventDefault();
        e.stopPropagation();
        const target=window.ErbanComponent.target(body,part);
        open(target.kind==='math'?'math':'refs',null,target,body);
      },true);
    }
    function watchFrames() {
      for (const frame of document.querySelectorAll(insert.frames)) watchEditor(frame.contentDocument);
    }
    watchEditor(document);
    document.addEventListener('load',e=>{
      if (e.target.matches?.(insert.frames)) watchEditor(e.target.contentDocument);
    },true);
    row.addEventListener('mousedown',e=>{ if (e.target.closest('button')) e.preventDefault(); });
    row.addEventListener('keydown',e=>{
      if (e.key==='Escape') {
        if (!ink.box.hidden) ink.close(true);
        else { hideSymbols(); symbols.focus(); }
      }
    });
    window.addEventListener('scroll',()=>{ if (!symbolBox.hidden) hideSymbols(); },true);

    function align() {
      if (!anchor?.isConnected || !dock) return;
      const rect=anchor.getBoundingClientRect();
      const top=Math.round(rect.bottom);
      row.hidden=top<=0 || !rect.height || top>=innerHeight;
      row.style.top=top+'px';
    }
    const observer = new ResizeObserver(align);
    function mount() {
      queued=false;
      watchFrames();
      const next = nativeRow();
      const fallback = !next && (document.querySelector('#js_appmsg_editor,#edui1,#ueditor_0') || insert.editableBody());
      const target = next || fallback;
      if (!target || target.ownerDocument!==document || target===document.body ||
          target.parentElement?.closest('[contenteditable=true],.ProseMirror')) {
        ink.close();
        row.remove();
        anchor=null;
        return;
      }
      let fixed=false;
      if (next) {
        for (let p=target;p && p!==document.body;p=p.parentElement) {
          if (getComputedStyle(p).position==='fixed') { fixed=true; break; }
        }
      }
      if (target===anchor && row.isConnected && fixed===dock &&
          (dock || (next?target.nextElementSibling===row:target.previousElementSibling===row))) {
        align();
        return;
      }
      ink.close();
      observer.disconnect();
      anchor=target;
      dock=fixed;
      row.hidden=false;
      row.classList.toggle('et-docked',dock);
      if (dock) { document.body.append(row); observer.observe(target); align(); }
      else {
        row.style.removeProperty('top');
        if (next) target.after(row);
        else target.before(row);
      }
    }
    function schedule() {
      if (queued) return;
      queued=true;
      requestAnimationFrame(mount);
    }
    const watch = new MutationObserver(records=>{
      if (!anchor?.isConnected || !row.isConnected) return schedule();
      if (records.every(r=>row.contains(r.target) || r.target.parentElement?.closest('.wx-source-overlay,[contenteditable=true],.ProseMirror'))) return;
      if (dock || anchor.matches('#edui1,#js_appmsg_editor,#ueditor_0,.ProseMirror')) {
        clearTimeout(timer);
        timer=setTimeout(schedule,180);
      }
    });
    mount();
    watch.observe(document.body,{childList:true,subtree:true});
    window.addEventListener('resize',schedule);
    window.addEventListener('scroll',align,{passive:true});
  }
  window.ErbanToolbar={start};
})();
