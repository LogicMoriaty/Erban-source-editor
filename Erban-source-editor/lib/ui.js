// Static line icons and navigation shared by the editor and publishing tools.
(function () {
  'use strict';
  const paths = {
    math:'M19 4H5l8 8-8 8h14M19 4v3m0 10v3',
    refs:'M5 4h13a1 1 0 0 1 1 1v15H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M4 18a2 2 0 0 1 2-2h13M8 8h7m-7 4h4',
    sidebar: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM9 4v16m7-11-3 3 3 3',
    fit: 'M4 9V5a1 1 0 0 1 1-1h4m6 0h4a1 1 0 0 1 1 1v4m0 6v4a1 1 0 0 1-1 1h-4m-6 0H5a1 1 0 0 1-1-1v-4',
    dim: 'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16ZM12 4v16M16 5.5v13',
    user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21c0-4 3-6 8-6s8 2 8 6',
    link: 'm10 14 4-4m-6 1-2 2a5 5 0 0 0 7 7l3-3m-8-10 3-3a5 5 0 0 1 7 7l-2 2',
    qr: 'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h-2zM21 15v3m-6 3h3m3 0h.01',
    stack: 'm12 2 10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5',
    code: 'M7 6l-6 6 6 6M17 6l6 6-6 6M14 4l-4 16',
    template: 'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM3 9h18M10 9v12',
    check: 'M9 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3M9 2h6v4H9zM8 13l3 3 5-6',
    history: 'M3 4v5h5M3 9a9 9 0 1 1 .5 7M12 7v5l3.5 2',
    format: 'M3 5h18M9 10h12M9 15h8M3 20h18M3 10l2 2.5L3 15',
    clean: 'M3 5h12M3 10h8M3 15h5M12 20l-2-2a1 1 0 0 1 0-1.4l8.3-8.3a1 1 0 0 1 1.4 0l2 2a1 1 0 0 1 0 1.4L13.4 20H22M14 13l4 4',
    guard: 'M12 2l8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5l8-3ZM8.5 11.5l2.5 2.6 4.5-5',
    tighten: 'M4 12h16M12 2v7m-3-3 3 3 3-3M12 22v-7m-3 3 3-3 3 3',
    undo: 'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3',
    find: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM16 16l5 5',
    import: 'M12 15V3M7 8l5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
    export: 'M12 3v12M7 10l5 5 5-5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
    close: 'M5.5 5.5l13 13M18.5 5.5l-13 13',
    down: 'M6 9l6 6 6-6',
    next: 'M9 6l6 6-6 6',
    refresh: 'M20 4v5h-5M4 20v-5h5M4.4 9a8 8 0 0 1 15.5 0M19.6 15a8 8 0 0 1-15.5 0',
    phone: 'M7 2h10a1.5 1.5 0 0 1 1.5 1.5v17A1.5 1.5 0 0 1 17 22H7a1.5 1.5 0 0 1-1.5-1.5v-17A1.5 1.5 0 0 1 7 2ZM11 18.5h2',
    reprint: 'M3 10V8a2 2 0 0 1 2-2h15m-4-4 4 4-4 4M21 14v2a2 2 0 0 1-2 2H4m4 4-4-4 4-4',
    pen: 'm4 15 12-12a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 20l-6 1 1-6ZM14 5l5 5M14 21h7',
    plus: 'M5 12h14M12 5v14',
    info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5M12 7.5v.3',
    external: 'M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5M14 3h7v7M21 3 10 14',
    ok: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12l3 3 5-6',
    image: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM3 17l5-5 4 4 4-5 5 6M15 8h.3'
  };
  function icon(name) {
    return '<svg aria-hidden="true" focusable="false" class="eb-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + paths[name] + '"/></svg>';
  }
  const brand = '<span class="eb-brand" title="贰伴"><img alt="" class="eb-mark" src="' + chrome.runtime.getURL('icons/icon64.png') + '"><span>贰伴</span></span>';
  const collapse = '<button type="button" class="eb-collapse">' + icon('sidebar') + '</button>';
  const splitter = '<div class="eb-splitter" role="separator" tabindex="0" aria-orientation="vertical" aria-label="预览栏宽度" title="拖动或按左右方向键调宽，双击或按回车复位"></div>';
  function nav(source) {
    const titles = { code:'源码编辑', math:'数学公式', refs:'参考文献', template:'结尾模板', check:'排版体检', history:'历史版本' };
    const buttons = Object.keys(titles).map(key => {
      const attr = source ? 'id="wsrc-' + key + '"' : 'data-page="' + key + '"';
      const content = icon(key) + '<span>' + titles[key] + '</span>';
      const label = ' title="' + titles[key] + '" aria-label="' + titles[key] + '"';
      return source && key === 'code' ? '<span class="active" aria-current="page"' + label + '>' + content + '</span>' :
        '<button type="button" ' + attr + label + '>' + content + '</button>';
    });
    return '<div class="eb-landscape" aria-hidden="true"></div>' + brand +
      '<nav class="eb-nav" aria-label="编辑工具">' + buttons.join('') + '</nav><div class="eb-theme"></div>';
  }
  function preview(title,source) {
    const stage = source ? 'wx-source-preview-stage' : 'eb-scroll';
    const id = source ? 'wsrc-preview-content' : 'eb-result';
    return '<div class="eb-caption">' + icon('phone') + '<span class="eb-preview-caption">' + title +
      '</span><div class="eb-size"><select class="eb-device" aria-label="手机预览尺寸"></select>' + icon('down') + '</div>' +
      '<button type="button" class="eb-fit" aria-label="整屏预览">' + icon('fit') + '<span>整屏</span></button>' +
      '<button type="button" class="eb-dim-preview" aria-label="柔光" aria-pressed="false" title="仅降低预览亮度，保留正文配色">' +
      icon('dim') + '<span>柔光</span></button></div>' +
      '<div class="eb-screen-host"><div class="' + stage + '" tabindex="0" role="region" aria-label="文章预览">' +
      '<div class="wx-source-phone-frame"><div class="wx-source-preview-content" id="' + id + '"></div></div></div></div>';
  }
  window.ErbanUI = { icon, nav, brand, preview, collapse, splitter };
})();
