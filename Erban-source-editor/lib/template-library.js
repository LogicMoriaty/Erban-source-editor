// Read only template content already rendered by the platform. No cookies,
// private endpoints, cross-origin frame access or simulated "insert" clicks.
(function () {
  'use strict';
  const pub = window.ErbanPublishing;
  const pageTemplates = new Map();
  const ignore = '.wx-source-overlay,.wx-erban-actions,[contenteditable="true"],.ProseMirror,#js_content';
  const cards = [
    '[data-template-id]', '[data-template-name]', '[data-template-content]', '[data-tpl-id]',
    '[data-tpl-name]', '[data-tpl-content]', '[class*="template" i]', '[class*="tpl_item" i]',
    '[class*="tpl-item" i]', '[id*="template" i]', '[role="dialog"]', '.weui-desktop-dialog'
  ].join(',');
  const bodies = [
    '[data-template-content]', '[data-tpl-content]', '[data-html]', '[data-content]', 'textarea',
    'template', 'iframe', '[class*="content" i]', '[class*="preview" i]', '[class*="rich_media" i]'
  ].join(',');
  const titlePattern = /(?:\d{1,2}|[一二三四五六七八九十]{1,2}|xx)\s*月\s*[-·_ ]*top\s*10/i;
  const hints = /top\s*10|这里复制正文|YourName/i;
  const observed = new WeakSet();
  let timer;

  function titleFor(node) {
    const label = node.querySelector('[class*="title" i],[class*="name" i],h3,h4');
    const name = node.dataset.templateName || node.dataset.tplName || node.dataset.name || node.getAttribute('title') ||
      (label && label.textContent.trim()) || '';
    const month = (name + ' ' + node.textContent.slice(0, 150)).match(titlePattern);
    if (month) return month[0];
    return name.length < 65 ? name : '';
  }

  function contents(el) {
    if (el.matches('iframe')) return el.contentDocument?.body?.innerHTML || '';
    if (el.matches('textarea')) return el.value;
    return el.dataset.templateContent || el.dataset.tplContent || el.dataset.html ||
      el.dataset.content || el.innerHTML;
  }

  function scanDocument(doc, depth) {
    if (!doc?.body || depth > 2) return;
    if (!observed.has(doc)) {
      observed.add(doc);
      new MutationObserver(records => {
        if (records.some(r => r.target.nodeType === 1 && !r.target.closest(ignore) &&
            (r.target.closest(cards) || Array.from(r.addedNodes).some(n => n.nodeType === 1 &&
              !n.matches(ignore) && (n.matches(cards) || n.querySelector(cards) || hints.test(n.textContent.slice(0, 500))))))) {
          clearTimeout(timer);
          timer = setTimeout(scan, 120);
        }
      }).observe(doc.body, { childList:true, subtree:true });
      doc.addEventListener('load', event => {
        if (event.target.tagName === 'IFRAME') scan();
      }, true);
    }
    const candidates = new Set(doc.querySelectorAll(cards));
    // Some versions only expose a monthly title and an adjacent preview.
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode;
      if (text.length > 100 || !titlePattern.test(text.data) || text.parentElement.closest(ignore)) continue;
      let node = text.parentElement;
      for (let i = 0; i < 4 && node && node !== doc.body; i++, node = node.parentElement) {
        candidates.add(node);
        if (node.querySelector('iframe,template,[data-content]') || /编辑\s*[:：]/.test(node.textContent)) break;
      }
    }
    for (const card of candidates) {
      if (card.closest(ignore) || card.querySelector(ignore) || card.matches('script,style')) continue;
      const name = titleFor(card);
      if (!name && card.querySelector(cards)) continue;
      const nodes = [...card.querySelectorAll(bodies), card];
      for (const node of nodes) {
        const raw = contents(node);
        if (!raw || raw.length > 1500000 || (raw.match(/近期热门文章\s*Top\s*10/gi) || []).length > 1) continue;
        if (!hints.test(raw) && (!name || titlePattern.test(name) || !node.matches(bodies) ||
            !card.matches('[data-template-id],[data-tpl-id],[data-template-name],[data-tpl-name],[class*="template" i]'))) continue;
        try {
          const model = pub.parseLibraryItem(raw);
          // A native preview and its surrounding card often contain the same markup.
          const existing = Array.from(pageTemplates.values()).find(item => item.model.html === model.html);
          if (existing && !name) break;
          if (existing && existing.name === '微信模板预览' && name) pageTemplates.delete(existing.name);
          const key = name || existing?.name || '微信模板预览';
          pageTemplates.set(key, { name:key, model, origin:'微信模板库' });
          if (pageTemplates.size > 60) pageTemplates.delete(pageTemplates.keys().next().value);
          break;
        } catch (_) { /* a title alone or a truncated card cannot supply the footer */ }
      }
    }
    for (const frame of doc.querySelectorAll('iframe')) {
      if (!frame.closest(ignore) && frame.id !== 'ueditor_0') scanDocument(frame.contentDocument, depth + 1);
    }
  }

  function scan() {
    scanDocument(document, 0);
    return Array.from(pageTemplates.values()).sort((a,b) =>
      Number(titlePattern.test(b.name)) - Number(titlePattern.test(a.name)) ||
      b.name.localeCompare(a.name, 'zh-Hans-CN', { numeric:true }));
  }

  function nativeButton() {
    const controls = document.querySelectorAll(
      '#js_toolbar_0 [title], #edui1 [title], [role="toolbar"] [aria-label], [data-command="template"],' +
      'button[title="模板"], [role="button"][title="模板"], #js_editor_insert_template, #js_insert_template'
    );
    return Array.from(controls).find(el => !el.closest(ignore + ',.wx-source-tools') && el.getClientRects().length &&
      !el.disabled && /^(我的|插入)?模[板版](库)?$/.test((el.title || el.getAttribute('aria-label') || el.textContent).trim()));
  }

  const memory = new Map();
  let queue = Promise.resolve();
  function historyKey() {
    const key = pub.draftKey(location.search);
    const active = document.querySelector('#js_appmsg_list .selected, #js_appmsg_list .current, .appmsg_item.current');
    const index = active?.dataset.id || active?.dataset.index || '';
    return key ? key + (index ? '.' + index : '') : '';
  }
  async function history(key) {
    return memory.get(key) || (key && (await chrome.storage.local.get(key))[key]) || [];
  }
  function snapshot(html, label) {
    const key = historyKey();
    const save = async function () {
      const list = pub.addSnapshot(await history(key), html, label);
      memory.set(key, list);
      if (key) await chrome.storage.local.set({ [key]:list });
    };
    queue = queue.then(save, save);
    return queue;
  }
  async function savedTemplates() {
    return (await chrome.storage.local.get('erban.templates'))['erban.templates'] || [];
  }
  async function saveTemplate(name, model) {
    const others = (await savedTemplates()).filter(item => item.name !== name);
    if (others.length >= 24) throw new Error('本地模板已达 24 份，请先移除不用的模板');
    await chrome.storage.local.set({ 'erban.templates':[{ name, html:model.html }, ...others] });
  }
  async function removeTemplate(name) {
    const others = (await savedTemplates()).filter(item => item.name !== name);
    await chrome.storage.local.set({ 'erban.templates':others });
  }
  window.ErbanLibrary = { scan, nativeButton, history, historyKey, snapshot, savedTemplates, saveTemplate, removeTemplate };
  if (window.self === window.top && /appmsg_edit/.test(location.href)) scan();
})();
