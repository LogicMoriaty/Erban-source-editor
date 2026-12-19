// UI preferences stay in the extension. Never style the host document or edit the draft.
(function () {
  'use strict';
  const key = 'erban.theme';
  const views = new Map();
  let mode = 'dark';
  let revision = 0;

  const paths = {
    light: 'M12 7a5 5 0 1 0 .01 10A5 5 0 0 0 12 7M12 1.5V4m0 16v2.5M1.5 12H4m16 0h2.5M4.6 4.6 6.4 6.4m11.2 11.2 1.8 1.8M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8',
    dark: 'M21 14.1A9.4 9.4 0 0 1 9.9 3a9.25 9.25 0 1 0 11.1 11.1ZM17 3v5m-2.5-2.5h5'
  };
  function render(root, buttons) {
    root.dataset.ebTheme = mode;
    for (const btn of buttons) btn.setAttribute('aria-pressed',String(btn.dataset.mode === mode));
  }
  function apply(value) {
    revision++;
    mode = value === 'light' ? 'light' : 'dark';
    for (const [root,buttons] of views) render(root,buttons);
  }
  async function select(next) {
    if (next === mode) return;
    apply(next);
    try {
      await chrome.storage.local.set({ [key]:next });
    } catch (_) { /* Keep the selection for this tab if extension storage is unavailable. */ }
  }
  function mount(root) {
    const buttons = [];
    for (const view of root.querySelectorAll('.eb-landscape')) {
      view.innerHTML = window.erbanLandscape();
    }
    for (const group of root.querySelectorAll('.eb-theme')) {
      group.setAttribute('role','group');
      group.setAttribute('aria-label','界面模式');
      for (const [value,label] of [['light','白天'],['dark','黑夜']]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.mode = value;
        btn.title = label + '模式';
        btn.setAttribute('aria-label', btn.title);
        btn.innerHTML = '<svg class="eb-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + paths[value] + '"/></svg><span>' + label + '</span>';
        btn.onclick = () => select(value);
        group.appendChild(btn);
        buttons.push(btn);
      }
    }
    views.set(root,buttons);
    render(root,buttons);
  }
  async function restore() {
    const stamp = revision;
    try {
      chrome.storage.onChanged?.addListener((changes,area) => {
        if (area === 'local' && changes[key]) apply(changes[key].newValue);
      });
      const saved = await chrome.storage.local.get(key);
      if (stamp === revision) apply(saved[key]);
    } catch (_) { /* Default to night mode. */ }
  }
  window.ErbanTheme = { mount, current: () => mode };
  restore();
})();
