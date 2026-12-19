/**
 * 贰伴 — isolated editor UI and article toolbar.
 */
(function () {
  'use strict';

  if (window.self !== window.top || !/appmsg_edit/.test(window.location.href)) return;

  var utils = window.ErbanEditorUtils;
  var dialogEl = null;
  var isDirty = false;
  var isDialogOpen = false;
  var lastSavedContent = '';
  var lastArticleHTML = null;
  var session = 0;
  var busy = false;
  var quickUndo = null;
  var sourceUndo = null;
  var pendingCleanup = '';
  var toolbarButtons = null;
  var publishingPanel = null;
  var selectedPlainText = '';
  var direct = null;
  var shortcut = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl';
  var library = window.ErbanLibrary;
  var ui = window.ErbanUI;
  var icon = ui.icon;
  var publishing = window.ErbanPublishing;

  function sendRequest(type, extra) {
    return new Promise(function (resolve, reject) {
      var requestId = crypto.randomUUID();
      var response = type === 'GET_CONTENT' ? 'CONTENT_RESULT' : 'SET_RESULT';
      var timer = setTimeout(function () {
        stop();
        reject(new Error('编辑器未响应，请刷新页面后重试'));
      }, type === 'SET_CONTENT' ? 9000 : 5000);
      function stop() {
        clearTimeout(timer);
        window.removeEventListener('wx-source-editor-resp', receive);
      }
      function receive(event) {
        var detail = event.detail;
        if (!detail || detail.requestId !== requestId || detail.type !== response) return;
        stop();
        if (!detail.data || !detail.data.success) {
          reject(new Error((detail.data && detail.data.error) || '无法访问正文'));
        } else {
          resolve(detail.data.html);
        }
      }
      window.addEventListener('wx-source-editor-resp', receive);
      window.dispatchEvent(new CustomEvent('wx-source-editor-req', {
        detail: Object.assign({ type: type, requestId: requestId }, extra)
      }));
    });
  }

  function setStatus(type, message) {
    var el = getEl('wsrc-status');
    el.textContent = message;
    el.className = 'wx-source-status ' + type;
  }

  function refreshControls() {
    if (toolbarButtons) {
      toolbarButtons.querySelectorAll('button').forEach(function (btn) { btn.disabled = busy; });
      toolbarButtons.querySelector('.wx-undo-end-btn').hidden = !quickUndo;
    }
    if (!isDialogOpen) return;
    var locked = busy || lastArticleHTML === null;
    getEl('wsrc-textarea').readOnly = locked;
    dialogEl.querySelectorAll('.wx-source-header .eb-nav button, .wx-source-tools button, .wx-source-searchbar button, #wsrc-btn-apply').forEach(function (btn) {
      btn.disabled = locked;
    });
    getEl('wsrc-undo').disabled = locked || !sourceUndo;
  }

  function setBusy(value) {
    busy = value;
    refreshControls();
  }

  async function writeAndRead(html, before) {
    await sendRequest('SET_CONTENT', { html: html, expected: before });
    // Allow the editor's document model to finish reconciling the DOM.
    await new Promise(function (resolve) { setTimeout(resolve, 300); });
    try {
      return await sendRequest('GET_CONTENT');
    } catch (err) {
      throw new Error('已提交，未能复查，请核对正文。' + err.message);
    }
  }

  async function writeArticle(html, before, mode) {
    try {
      await library.snapshot(before, mode === 'trim' || mode === 'guard' ? '文末清理前' : '写入前');
    } catch (err) {
      showToast('info', '本机存储不足，快照仅保留在本页。可导出 HTML 备份。');
    }
    var actual = await writeAndRead(html, before);
    var guarded = mode === 'guard';
    if (mode === 'trim') {
      var checked = utils.cleanArticleEnd(actual);
      if (checked.changed) throw new Error('微信未保留末图的间距修改，请检查文末模板');
      if (checked.removed && !utils.hasEndGuard(actual)) {
        // Only retry a verified, isolated change to the tail. Never overwrite
        // other edits, switch articles or loop against the editor.
        if (utils.prepareArticleHTML(checked.html) !== utils.prepareArticleHTML(html)) {
          throw new Error('复查发现正文有变化且仍有空行，请核对文章，未再次写入');
        }
        html = utils.preventTrailingLine(actual).html;
        actual = await writeAndRead(html, actual);
        guarded = true;
      }
    }
    if (guarded && !utils.hasEndGuard(actual)) {
      throw new Error('微信未保留防回弹占位，请核对文末并用手机预览');
    }
    if (actual === before && html !== before && !guarded) {
      if (mode==='scriptText') throw new Error('微信未保留字符替换，原文未变');
      if (mode==='scriptStyle') throw new Error('微信未保留这段文字的上下标格式，可用行内公式排版');
      throw new Error('微信返回的正文未变化，请核对后重试');
    }
    return { html: actual, guarded: guarded, matches: equivalentHTML(html, actual) };
  }

  function equivalentHTML(expected, actual) {
    if (expected === actual) return true;
    // Compare browser normalization (quotes, entities) in an inert template.
    // Always write the original source string, never the comparison DOM.
    function normalize(html) {
      var template = document.createElement('template');
      template.innerHTML = utils.prepareArticleHTML(html);
      template.content.querySelectorAll('[style]').forEach(function (el) {
        if (el.style && el.style.cssText) el.setAttribute('style', el.style.cssText);
      });
      return template.innerHTML;
    }
    return normalize(expected) === normalize(actual);
  }

  function cleanupMessage(result) {
    var parts = [];
    if (result.removed) parts.push('清理文末 ' + result.removed + ' 处空白');
    if (result.changed) parts.push('收紧末图模板 ' + result.changed + ' 处间距');
    return '已' + parts.join('，');
  }

  async function quickClean(undo, guard) {
    if (busy || isDialogOpen || (undo && !quickUndo)) return;
    setBusy(true);
    try {
      var before = await sendRequest('GET_CONTENT');
      if (undo) {
        if (before !== quickUndo.after || location.href !== quickUndo.url) {
          quickUndo = null;
          throw new Error('正文已变化，无法安全撤销');
        }
        var restored = await writeArticle(quickUndo.before, before, '');
        quickUndo = null;
        if (!restored.matches) throw new Error('撤销后正文和备份不一致，请核对微信编辑器内容');
        showToast('success', '已撤销文末清理');
        return;
      }
      var result = guard ? utils.preventTrailingLine(before) : utils.cleanArticleEnd(before);
      if (result.html === before) {
        showToast('info', utils.hasEndGuard(before) ? '已启用防回弹' :
          '未发现可清理的空行。保存后才出现时，请用「防回弹」');
        return;
      }
      var written = await writeArticle(result.html, before, guard ? 'guard' : 'trim');
      if (!written.matches) {
        quickUndo = null;
        throw new Error('微信返回的正文与提交内容存在差异，请核对后保存。为保护后续编辑，已停用撤销');
      }
      quickUndo = { before: before, after: written.html, url: location.href };
      showToast('success', written.guarded ? '已加入零高度占位，请保存后用手机预览' :
        cleanupMessage(result) + '，请保存后预览');
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  function exportSource() {
    var source = getEl('wsrc-textarea').value;
    var html = source === lastSavedContent ? lastArticleHTML : utils.prepareArticleHTML(source);
    var url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    var link = document.createElement('a');
    link.href = url;
    link.download = '公众号正文-' + new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '.html';
    link.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
    setStatus('info', '已请求导出正文 HTML，图片保留原始地址');
  }

  // ============================================================
  //  Editor Dialog
  // ============================================================
  function createEditorDialog() {
    if (dialogEl) return;
    dialogEl = document.createElement('div');
    dialogEl.className = 'wx-source-overlay';
    dialogEl.innerHTML = [
      '<div class="wx-source-dialog" role="dialog" aria-modal="true" aria-label="贰伴源码编辑">',
      ' <div class="wx-source-header">' + ui.nav(true) + '</div>',
      ' <div class="eb-topbar">' + ui.collapse + '<h2>源码编辑</h2>',
      '  <label class="wx-source-check-label"><input type="checkbox" id="wsrc-toggle-preview" role="switch">实时预览</label>',
      '  <button class="wx-source-btn-close" id="wsrc-btn-close" aria-label="关闭源代码编辑器">' + icon('close') + '</button>',
      ' </div>',
      ' <div class="wx-source-body"><div class="eb-code-area">',
      ' <div class="wx-source-tools">',
      '  <button id="wsrc-trim" title="清理文末空段、换行和末图模板多余的底部间距">' + icon('clean') + '清理文末空行</button>',
      '  <button id="wsrc-btn-format">' + icon('format') + '格式化</button>',
      '  <button id="wsrc-find-open" title="查找替换 (' + shortcut + '+F)" aria-label="查找替换">' + icon('find') + '<span>查找</span></button>',
      '  <button id="wsrc-undo" title="撤销上一次工具操作" aria-label="撤销上一次工具操作" disabled>' + icon('undo') + '<span>撤销</span></button>',
      '  <div class="eb-more">',
      '   <button id="wsrc-more" aria-expanded="false" aria-controls="wsrc-extra">更多' + icon('down') + '</button>',
      '   <div id="wsrc-extra" hidden>',
      '    <button id="wsrc-btn-import">' + icon('import') + '导入 HTML</button>',
      '    <button id="wsrc-export">' + icon('export') + '导出 HTML</button>',
      '    <hr>',
      '    <button id="wsrc-guard" title="清理并加入零高度段落，适用于保存后重新出现的空行">' + icon('guard') + '防止空行回弹</button>',
      '    <button id="wsrc-tighten" title="收紧末段和外层容器的底部间距，以及独立末图的行高">' + icon('tighten') + '收紧底部间距</button>',
      '   </div>',
      '  </div>',
      '  <input class="wx-source-file-input" id="wsrc-import-input" type="file" accept=".html,.htm,.txt,text/html,text/plain">',
      ' </div>',
      ' <div class="wx-source-searchbar" id="wsrc-searchbar"><input class="wx-source-search-input" id="wsrc-find-input" type="text" placeholder="查找" autocomplete="off"><span class="wx-source-search-count" id="wsrc-search-count">0/0</span><button class="wx-source-btn wx-source-search-btn" id="wsrc-find-prev" title="上一个">↑</button><button class="wx-source-btn wx-source-search-btn" id="wsrc-find-next" title="下一个">↓</button><input class="wx-source-search-input wx-source-replace-input" id="wsrc-replace-input" type="text" placeholder="替换为" autocomplete="off"><button class="wx-source-btn wx-source-search-btn" id="wsrc-replace-one">替换</button><button class="wx-source-btn wx-source-search-btn" id="wsrc-replace-all">全部</button><label class="wx-source-search-case"><input type="checkbox" id="wsrc-find-case"> Aa</label><button class="wx-source-btn-close" id="wsrc-search-close" aria-label="关闭查找">&times;</button></div>',
      ' <div class="wx-source-code-panel"><div class="wx-source-line-numbers" id="wsrc-line-numbers">1</div>',
      '  <div class="wx-source-editor-wrap"><pre class="wx-source-highlight" id="wsrc-highlight" aria-hidden="true"></pre><textarea class="wx-source-textarea" id="wsrc-textarea" aria-label="正文 HTML" placeholder="在此编辑 HTML 源代码…" spellcheck="false" wrap="off"></textarea></div>',
      ' </div></div>',
      ' <div class="wx-source-preview-panel" id="wsrc-preview-panel">',
      ui.preview('手机预览',true),
      ' </div>' + ui.splitter + '</div>',
      ' <div class="wx-source-footer">',
      '  <span class="wx-source-status" id="wsrc-status" role="status">就绪</span>',
      '  <button id="wsrc-missing" title="逐个定位缺少图片地址的标签" hidden></button>',
      '  <div class="wx-source-footer-right"><button class="wx-source-btn wx-source-btn-cancel" id="wsrc-btn-cancel">取消</button>',
      '   <button class="wx-source-btn wx-source-btn-apply" id="wsrc-btn-apply">应用<kbd>' + (/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl') + ' ↵</kbd></button></div>',
      ' </div>',
      '</div>'
    ].join('');
    document.body.appendChild(dialogEl);
    try { bindDialogEvents(); } catch (e) { console.error('[贰伴] bindDialogEvents error:', e); }
    window.ErbanTheme.mount(dialogEl);
    window.ErbanLayout.mount(dialogEl);
    var dimmers = dialogEl.querySelectorAll('.eb-caption .eb-dim-preview');
    dimmers.forEach(function (button) {
      button.onclick = function () {
        var active = dialogEl.classList.toggle('eb-dimmed');
        dimmers.forEach(function (btn) { btn.setAttribute('aria-pressed', String(active)); });
      };
    });
  }

  function getEl(id) { return dialogEl.querySelector('#' + id); }

  function bindDialogEvents() {
    try {
      var textarea = getEl('wsrc-textarea');
      var lineNumbers = getEl('wsrc-line-numbers');
      var highlightLayer = getEl('wsrc-highlight');
      var previewPanel = getEl('wsrc-preview-panel');
      var previewContent = getEl('wsrc-preview-content');
      var previewToggle = getEl('wsrc-toggle-preview');
      var searchBar = getEl('wsrc-searchbar');
      var findInput = getEl('wsrc-find-input');
      var replaceInput = getEl('wsrc-replace-input');
      var searchCount = getEl('wsrc-search-count');
      var caseToggle = getEl('wsrc-find-case');
      var searchState = { matches: [], activeIndex: -1 };

      // Use .onclick (DOM property, NOT HTML attribute) to bypass WeChat's CSP
      var closeBtn = getEl('wsrc-btn-close');
      var cancelBtn = getEl('wsrc-btn-cancel');
      var applyBtn = getEl('wsrc-btn-apply');
      var importBtn = getEl('wsrc-btn-import');
      var importInput = getEl('wsrc-import-input');
      var formatBtn = getEl('wsrc-btn-format');
      var findPrevBtn = getEl('wsrc-find-prev');
      var findNextBtn = getEl('wsrc-find-next');
      var replaceOneBtn = getEl('wsrc-replace-one');
      var replaceAllBtn = getEl('wsrc-replace-all');
      var searchCloseBtn = getEl('wsrc-search-close');

      var more = getEl('wsrc-more');
      var extra = getEl('wsrc-extra');
      function setMore(open) {
        extra.hidden = !open;
        more.setAttribute('aria-expanded', String(open));
      }
      more.onclick = function () { setMore(extra.hidden); };
      extra.onclick = function (event) {
        if (event.target.closest('button')) {
          setMore(false);
          more.focus();
        }
      };
      dialogEl.addEventListener('pointerdown', function (event) {
        if (!more.parentElement.contains(event.target)) setMore(false);
      });
      dialogEl.addEventListener('focusin', function (event) {
        if (!more.parentElement.contains(event.target)) setMore(false);
      });
      dialogEl.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && !extra.hidden) {
          event.preventDefault();
          event.stopPropagation();
          setMore(false);
          more.focus();
        }
      }, true);
      getEl('wsrc-find-open').onclick = function () {
        if (searchBar.classList.contains('visible')) closeSearch();
        else openSearch();
      };

      var missing = [];
      var selectedMissing = -1;
      var checkTimer;
      var checkBtn = getEl('wsrc-missing');
      var undoBtn = getEl('wsrc-undo');
      publishingPanel = window.createErbanPanel(dialogEl, {
        source: function () { return direct ? direct.source : textarea.value; },
        direct: function () { return direct; },
        commit: commitDirect,
        finish: finishDirect,
        selection: function () {
          if (direct) return direct;
          var a = window.ErbanInsert.anchor(textarea.value,textarea.selectionStart,textarea.selectionEnd);
          return {anchor:a,text:a.text || (textarea.selectionStart===0 ? selectedPlainText : '')};
        },
        dirty: function () { return isDirty; },
        leave: closeEditor,
        editable: function () { return isDialogOpen && !busy && (!!direct || !textarea.readOnly); },
        replace: replaceSource,
        repair: function (value, message) { replaceSource(value, message, pendingCleanup); },
        focus: function () { textarea.focus(); },
        locate: locateSource
      });
      ['template','history','check','math','refs'].forEach(function (name) {
        getEl('wsrc-' + name).onclick = function () { publishingPanel.open(name); };
      });

      function updateMissing() {
        clearTimeout(checkTimer);
        missing = utils.findMissingImages(textarea.value);
        selectedMissing = -1;
        checkBtn.hidden = !missing.length;
        checkBtn.textContent = missing.length + ' 张图片缺少地址 ›';
      }
      checkBtn.onclick = function () {
        if (checkTimer) { updateMissing(); checkTimer = null; }
        if (!missing.length) return setStatus('info', '未发现缺少地址的图片，此检查不验证网络可用性');
        selectedMissing = (selectedMissing + 1) % missing.length;
        var match = missing[selectedMissing];
        locateSource(match.start, match.end);
        setStatus('info', '图片缺少 src 和 data-src 地址 · ' + (selectedMissing + 1) + '/' + missing.length + '，再次点击定位下一处');
      };

      function replaceSource(value, message, mode) {
        if (value === textarea.value) { setStatus('info', '当前源码无需修改'); return; }
        var previous = { html: textarea.value, mode: pendingCleanup, top: textarea.scrollTop, start: textarea.selectionStart };
        textarea.value = value;
        textarea.dispatchEvent(new Event('input'));
        sourceUndo = previous;
        pendingCleanup = mode || '';
        refreshControls();
        if (mode) {
          textarea.setSelectionRange(value.length, value.length);
          textarea.scrollTop = textarea.scrollHeight;
          var stage = previewPanel.querySelector('.wx-source-preview-stage');
          stage.scrollTop = stage.scrollHeight;
          syncEditorScroll();
        } else {
          textarea.setSelectionRange(0, 0);
          textarea.scrollTop = textarea.scrollLeft = 0;
          previewPanel.querySelector('.wx-source-preview-stage').scrollTop = 0;
          syncEditorScroll();
        }
        setStatus('success', message + ' · 尚未应用');
      }

      undoBtn.onclick = function () {
        if (!sourceUndo) return;
        var undo = sourceUndo;
        textarea.value = undo.html;
        textarea.dispatchEvent(new Event('input'));
        pendingCleanup = undo.mode;
        textarea.focus();
        textarea.setSelectionRange(undo.start, undo.start);
        textarea.scrollTop = undo.top;
        syncEditorScroll();
        setStatus('info', isDirty ? '已撤销上一步 · 尚未应用' : '已撤销上一步');
      };
      getEl('wsrc-export').onclick = exportSource;
      getEl('wsrc-trim').onclick = function () {
        var result = utils.cleanArticleEnd(textarea.value);
        if (result.html === textarea.value) return setStatus('info', '未发现可清理的空行。若保存后才出现，请用「防止空行回弹」');
        replaceSource(result.html, cleanupMessage(result), 'trim');
      };
      getEl('wsrc-guard').onclick = function () {
        var result = utils.preventTrailingLine(textarea.value);
        if (result.html === textarea.value) return setStatus('info', '当前无需或无法添加占位，请检查正文结构');
        replaceSource(result.html, '已清理并加入零高度占位，应用后请保存并预览', 'guard');
      };
      getEl('wsrc-tighten').onclick = function () {
        var result = utils.tightenArticleEnd(textarea.value);
        if (!result.changed) return setStatus('info', '未发现可收紧的底部间距，请先检查文末空行');
        replaceSource(result.html, '已收紧 ' + result.changed + ' 处底部间距，请核对预览', pendingCleanup || 'spacing');
      };

      closeBtn.onclick = cancelBtn.onclick = closeEditor;
      applyBtn.onclick = applyChanges;
      importBtn.onclick = function () {
        importInput.value = '';
        importInput.click();
      };
      importInput.onchange = function () {
        var file = importInput.files && importInput.files[0];
        if (!file) return;
        if (!utils.isSupportedImportFile(file)) return setStatus('error', '请选择 HTML 或文本文件');
        var reader = new FileReader();
        var opened = session;
        var snapshot = textarea.value;
        reader.onload = function () {
          if (opened !== session || !isDialogOpen) return;
          if (busy || textarea.value !== snapshot) return setStatus('error', '源码已变化，请重新选择文件');
          replaceSource(String(reader.result || ''), '已导入 ' + file.name);
        };
        reader.onerror = function () {
          if (opened === session) setStatus('error', '读取失败：' + file.name);
        };
        reader.readAsText(file, 'utf-8');
      };
      formatBtn.onclick = function () {
        replaceSource(utils.formatSourceHTML(textarea.value), '已格式化', pendingCleanup);
      };

      if (findInput) findInput.oninput = function () { searchState.activeIndex = -1; updateSearch(true, true); };
      if (caseToggle) caseToggle.onchange = function () { searchState.activeIndex = -1; updateSearch(true, true); };
      if (findPrevBtn) findPrevBtn.onclick = function (e) { e.preventDefault(); goToMatch(-1, false); };
      if (findNextBtn) findNextBtn.onclick = function (e) { e.preventDefault(); goToMatch(1, false); };
      if (replaceOneBtn) replaceOneBtn.onclick = function (e) { e.preventDefault(); replaceCurrentMatch(); };
      if (replaceAllBtn) replaceAllBtn.onclick = function (e) { e.preventDefault(); replaceAllMatches(); };
      if (searchCloseBtn) searchCloseBtn.onclick = function (e) { e.preventDefault(); closeSearch(); };
      if (findInput) findInput.onkeydown = handleSearchKeydown;
      if (replaceInput) replaceInput.onkeydown = handleSearchKeydown;

      if (previewToggle) previewToggle.onchange = function () {
        if (this.checked) { previewPanel.classList.add('visible'); updatePrev(); } else { previewPanel.classList.remove('visible'); }
      };

      textarea.addEventListener('input', function () {
        selectedPlainText = '';
        if (!publishingPanel.visible()) publishingPanel.reset();
        sourceUndo = null;
        pendingCleanup = '';
        undoBtn.disabled = true;
        isDirty = (textarea.value !== lastSavedContent);
        if (!busy && lastArticleHTML !== null) setStatus('info', isDirty ? '尚未应用' : '没有待应用的修改');
        clearTimeout(checkTimer);
        checkTimer = setTimeout(function () { checkTimer = null; updateMissing(); }, 220);
        updateLines();
        updateHighlight();
        if (searchBar.classList.contains('visible')) updateSearch(false, false, true);
        if (previewToggle.checked) updatePrev();
      });
      textarea.addEventListener('scroll', syncEditorScroll);
      textarea.addEventListener('click', revealPreview);
      textarea.addEventListener('keyup', function (e) {
        if (/^(Arrow|Home|End|Page)/.test(e.key)) revealPreview();
      });
      textarea.addEventListener('keydown', function (e) {
        if (e.metaKey && e.altKey && e.code==='KeyF') { e.preventDefault(); e.stopPropagation(); openSearch(true); return; }
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && String(e.key || '').toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); openSearch(); return; }
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && String(e.key || '').toLowerCase() === 'h') { e.preventDefault(); e.stopPropagation(); openSearch(true); return; }
        if (e.key === 'Tab' && !textarea.readOnly) {
          e.preventDefault();
          textarea.setRangeText('  ', textarea.selectionStart, textarea.selectionEnd, 'end');
          textarea.dispatchEvent(new Event('input'));
        }
        if (e.key === 'Enter' && (e.ctrlKey||e.metaKey)) { e.preventDefault(); applyChanges(); }
        if (e.key === 'Escape') { e.preventDefault(); if (searchBar.classList.contains('visible')) closeSearch(); else closeEditor(); }
      });
      dialogEl.onclick = function (e) { if (e.target === dialogEl) closeEditor(); };

      function updateLines() { var lines=textarea.value.split('\n'),n=''; for(var i=1;i<=Math.max(lines.length,1);i++)n+=i+'\n'; lineNumbers.textContent=n; }
      function updateHighlight() {
        if (!highlightLayer) return;
        if (utils.highlightHTMLSource) {
          highlightLayer.innerHTML = utils.highlightHTMLSource(textarea.value);
        } else {
          highlightLayer.textContent = textarea.value || '\n';
        }
        syncEditorScroll();
      }
      function syncEditorScroll() {
        lineNumbers.scrollTop = textarea.scrollTop;
        if (highlightLayer) {
          highlightLayer.scrollTop = textarea.scrollTop;
          highlightLayer.scrollLeft = textarea.scrollLeft;
        }
      }
      var previewNodes = [];
      var selectedPreview;
      function locateSource(start, end) {
        textarea.focus();
        textarea.setSelectionRange(start, end);
        scrollSelectionIntoView(start);
        revealPreview();
      }
      function revealPreview() {
        if (!previewToggle.checked) return;
        var cursor = textarea.selectionStart;
        var target;
        for (var i = 0; i < previewNodes.length; i++) {
          var node = previewNodes[i];
          if (Number(node.dataset.ebSource) > cursor) break;
          if (cursor < Number(node.dataset.ebEnd) && node.getClientRects().length) target = node;
        }
        if (selectedPreview) selectedPreview.classList.remove('eb-located');
        selectedPreview = target;
        if (target) {
          target.classList.add('eb-located');
          target.scrollIntoView({ block:'nearest', inline:'nearest' });
        }
      }
      previewContent.addEventListener('click', function (event) {
        event.preventDefault();
        var target = event.target.closest('[data-eb-source][data-eb-end]');
        if (!target || !previewContent.contains(target)) return;
        locateSource(Number(target.dataset.ebSource), Number(target.dataset.ebEnd));
        setStatus('info', '已定位预览对应的源码');
      });
      function updatePrev() {
        try {
          previewContent.innerHTML = publishing.mappedPreview(textarea.value);
          previewNodes = previewContent.querySelectorAll('[data-eb-source][data-eb-end]');
          selectedPreview = null;
        } catch (err) {
          previewNodes = [];
          previewContent.textContent = '预览渲染失败: ' + err.message;
        }
      }
      function openSearch(focusReplace) {
        searchBar.classList.add('visible');
        var selected = textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
        if (selected && selected.indexOf('\n') === -1) findInput.value = selected;
        updateSearch(true, true);
        setTimeout(function () {
          var target = focusReplace ? replaceInput : findInput;
          target.focus();
          target.select();
        }, 0);
      }
      function closeSearch() {
        searchBar.classList.remove('visible');
        textarea.focus();
      }
      function updateSearch(selectFirst, keepSearchFocus, countOnly) {
        var query = findInput.value;
        searchState.matches = utils.findTextMatches ? utils.findTextMatches(textarea.value, query, { caseSensitive: caseToggle.checked }) : [];
        if (!query || !searchState.matches.length) {
          searchState.activeIndex = -1;
          searchCount.textContent = query ? '0/0' : '0/0';
          return;
        }
        if (searchState.activeIndex < 0 || searchState.activeIndex >= searchState.matches.length || selectFirst) {
          searchState.activeIndex = findMatchIndexAtOrAfter(textarea.selectionStart);
        }
        if (countOnly) {
          searchState.activeIndex = findMatchIndexAtOrAfter(textarea.selectionStart);
          searchCount.textContent = (searchState.activeIndex + 1) + '/' + searchState.matches.length;
          return;
        }
        selectMatch(searchState.activeIndex, keepSearchFocus);
      }
      function findMatchIndexAtOrAfter(position) {
        for (var i = 0; i < searchState.matches.length; i++) {
          if (searchState.matches[i].start >= position) return i;
        }
        return 0;
      }
      function selectMatch(index, keepSearchFocus) {
        if (!searchState.matches.length) return;
        var restoreFocus = keepSearchFocus && document.activeElement && document.activeElement !== textarea ? document.activeElement : null;
        searchState.activeIndex = (index + searchState.matches.length) % searchState.matches.length;
        var match = searchState.matches[searchState.activeIndex];
        textarea.focus();
        textarea.setSelectionRange(match.start, match.end);
        scrollSelectionIntoView(match.start);
        revealPreview();
        if (restoreFocus && restoreFocus.focus) restoreFocus.focus();
        searchCount.textContent = (searchState.activeIndex + 1) + '/' + searchState.matches.length;
      }
      function scrollSelectionIntoView(offset) {
        if (!utils.getScrollTopForTextOffset) return;
        var lineHeight = parseFloat(window.getComputedStyle(textarea).lineHeight) || 22;
        textarea.scrollTop = utils.getScrollTopForTextOffset(textarea.value, offset, {
          lineHeight: lineHeight,
          viewportHeight: textarea.clientHeight
        });
        syncEditorScroll();
      }
      function goToMatch(delta, keepSearchFocus) {
        updateSearch(false, keepSearchFocus);
        if (!searchState.matches.length) return;
        selectMatch(searchState.activeIndex + delta, keepSearchFocus);
      }
      function replaceCurrentMatch() {
        updateSearch();
        if (!searchState.matches.length) return;
        var match = searchState.matches[searchState.activeIndex];
        var replacement = replaceInput.value;
        textarea.value = textarea.value.slice(0, match.start) + replacement + textarea.value.slice(match.end);
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        searchState.activeIndex = findMatchIndexAtOrAfter(match.start + replacement.length);
        updateSearch();
        setStatus('info', '已替换 1 处');
      }
      function replaceAllMatches() {
        updateSearch();
        if (!searchState.matches.length) return;
        var matches = searchState.matches.slice();
        var replacement = replaceInput.value;
        var value = textarea.value;
        for (var i = matches.length - 1; i >= 0; i--) {
          value = value.slice(0, matches[i].start) + replacement + value.slice(matches[i].end);
        }
        textarea.value = value;
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        searchState.activeIndex = -1;
        updateSearch();
        setStatus('info', '已替换 ' + matches.length + ' 处');
      }
      function handleSearchKeydown(e) {
        if (e.key === 'Enter') { e.preventDefault(); e.shiftKey ? goToMatch(-1, true) : goToMatch(1, true); }
        if (e.key === 'Escape') { e.preventDefault(); closeSearch(); }
      }
      updateHighlight();
    } catch (e) {
      console.error('[贰伴] bindDialogEvents error:', e);
    }
  }

  // ============================================================
  //  Open / Close / Apply
  // ============================================================
  // A managed editor may update the DOM before its article model. Never
  // replace the whole article when the visible text and that model disagree.
  async function verifyScript(original,updated,active) {
    const key=library.historyKey();
    const insert=window.ErbanInsert;
    try {
      for (let pass=0;pass<2;pass++) {
        if (pass) await new Promise(resolve=>setTimeout(resolve,500));
        if (!active() || key!==library.historyKey()) return;
        const source=await sendRequest('GET_CONTENT');
        if (!active() || key!==library.historyKey() || insert.locate(source,updated) ||
            !insert.locate(source,original)) return;
      }
      showToast('info','微信读回的正文仍是原字符，可复制后手动粘贴',updated.text);
    } catch {
      if (active() && key===library.historyKey()) showToast('info','无法复查上下标，请在微信预览中核对',updated.text);
    }
  }

  // Formatting has its own transaction. Neither browser range deletion nor
  // native removeFormat is safe in a managed contenteditable.
  async function formatSelection(tool,selection,body,undo,color) {
    if (busy || isDialogOpen) return;
    const fmt=window.ErbanFormat;
    const key=library.historyKey(),doc=body.ownerDocument;
    const label=undo?'撤销格式':tool==='highlight'?'荧光笔':tool==='unhighlight'?'移除高亮':'清格式';
    const initial=body.innerHTML;
    let intervened=false;
    const onEdit=e=>{
      if (e.type!=='input' || e.isTrusted || e.inputType) intervened=true;
    };
    const events=['pointerdown','keydown','beforeinput','input','paste','cut','drop'];
    const docs=new Set([document,doc]);
    const current=()=>!intervened && key===library.historyKey() && body.isConnected &&
      (doc===document || doc.defaultView?.frameElement?.isConnected);
    setBusy(true);
    for (const d of docs) for (const event of events) d.addEventListener(event,onEdit,true);
    try {
      const before=await sendRequest('GET_CONTENT');
      if (!current() || initial!==body.innerHTML || (undo && (undo.key!==key || undo.after!==before || undo.live!==initial))) {
        throw new Error('正文已变化，未覆盖新内容。可在历史版本中查看原稿');
      }
      const original=fmt.content(before);
      if (!fmt.liveTextMatches(initial,original)) throw new Error('编辑区与微信读回的正文不一致，已取消写入');
      const next=undo?undo.before:fmt.apply(before,selection,tool,color);
      if (next===before) {
        showToast('info',tool==='clear'?'选区没有可清除的行内格式':tool==='unhighlight'?'选区没有可移除的高亮':'选区已使用该颜色');
        return;
      }
      if (!fmt.same(original,fmt.content(next))) throw new Error('格式修改会影响文字、链接或媒体，已取消写入');
      await library.snapshot(before,label+'前');
      if (!current() || initial!==body.innerHTML) throw new Error('正文已变化，已取消写入');
      const after=await writeAndRead(next,before);
      if (!current()) throw new Error('检测到其他操作，请核对正文。原稿已保存在历史版本');
      const actual=fmt.content(after);
      if (!fmt.same(original,actual)) {
        // Only undo a confirmed loss. A concurrent change is not ours to
        // roll back. Recheck both the live view and the API against the loss.
        if (fmt.loss(original,actual,selection) && fmt.content(body.innerHTML).text===actual.text &&
            await sendRequest('GET_CONTENT')===after && current()) {
          try {
            const restored=await writeAndRead(before,after);
            if (current() && fmt.same(original,fmt.content(restored)) && fmt.liveTextMatches(body.innerHTML,original)) {
              showToast('error','检测到微信丢失内容，已恢复原文');
              return;
            }
          } catch { /* Keep the pre-write snapshot available. */ }
        }
        throw new Error('微信返回的文字、链接或媒体有变化，请核对正文并查看历史版本');
      }
      if (!fmt.liveTextMatches(body.innerHTML,actual)) {
        throw new Error('编辑区与微信读回的正文不一致，请核对原文。快照已保存在历史版本');
      }
      if (!equivalentHTML(next,after)) {
        let retained=false;
        try { retained=!undo && fmt.apply(after,selection,tool,color)===after; } catch { /* cannot verify */ }
        if (!retained) throw new Error('微信未保留'+label+'效果或无法确认样式，文字已核对');
      }
      fmt.reselect(body,selection);
      const live=body.innerHTML;
      const reverse=undo?null:()=>formatSelection(tool,selection,body,{before,after,key,live});
      showToast('success',undo?'已撤销格式修改':tool==='clear'?'已清除选中文字的行内格式':
        tool==='unhighlight'?'已移除高亮':'已标记选中文字',null,reverse);
    } catch (err) {
      showToast('error',err.message);
    } finally {
      for (const d of docs) for (const event of events) d.removeEventListener(event,onEdit,true);
      setBusy(false);
    }
  }

  // A direct tool owns its original, unformatted source until it is closed.
  // It cannot share a pending source edit or write into another article.
  async function openPageTool(tool, captured, target, body) {
    if (busy || isDialogOpen) return;
    if (['highlight','unhighlight','clear'].includes(tool)) return formatSelection(tool,captured,body,null,target);
    const mark=tool==='superscript' || tool==='subscript' || tool==='baseline';
    if (!mark && tool!=='math' && tool!=='refs') return openEditor(tool,captured);
    const key=library.historyKey();
    setBusy(true);
    try {
      const source=await sendRequest('GET_CONTENT');
      if (key!==library.historyKey()) throw new Error('已切换文章，请重新操作');
      const at=window.ErbanInsert.locate(source,captured);
      if (mark) {
        const insert=window.ErbanInsert;
        const text=insert.scriptText(captured.text,tool);
        const updated=text && insert.convertedSelection(captured,text);
        const result=text?insert.scriptReplace(source,at,tool):insert.scriptMark(source,at,tool);
        if (source===result.html) return;
        const actual=await writeArticle(result.html,source,text?'scriptText':'scriptStyle');
        if (key!==library.historyKey()) throw new Error('已切换文章，请核对原稿');
        const hit=insert.locate(actual.html,updated || captured);
        const tag=tool==='superscript'?'sup':'sub';
        if (!actual.matches && (!hit || (!text && !(hit.parts || [hit]).every(p=>p.chain.some(n=>n.name===tag))))) {
          throw new Error('未能确认所选文字的上下标，请核对正文');
        }
        if (updated && body?.isConnected) {
          const range=insert.textRange(body,updated);
          if (range) {
            const sel=body.ownerDocument.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
        showToast('success',tool==='baseline'?'已还原上下标':tag==='sup'?'已设置上标':'已设置下标');
        return;
      }
      const edit=target && window.ErbanComponent.locate(source,target);
      if (!dialogEl) createEditorDialog();
      const sel=body?.ownerDocument.getSelection();
      const range=sel?.rangeCount && body.contains(sel.anchorNode)?sel.getRangeAt(0).cloneRange():null;
      direct={direct:true,tool,key,source,anchor:at,edit,body,range,text:at?.text || captured?.text || ''};
      isDialogOpen=true;
      lastArticleHTML=source;
      dialogEl.style.setProperty('display','flex','important');
      await publishingPanel.open(tool);
    } catch (err) {
      if (direct) finishDirect();
      const replacement=mark && window.ErbanInsert.scriptText(captured?.text,tool);
      showToast('error',err.message,replacement);
    } finally { setBusy(false); }
  }
  async function commitDirect(result) {
    if (!direct || busy || direct.key!==library.historyKey()) throw new Error('文章已切换，请取消后重新打开');
    setBusy(true);
    try {
      const written=await writeArticle(result.html,direct.source,'');
      const lost=window.ErbanCompose.lostFormatting(result.html,written.html);
      if (lost) throw new Error('微信可能过滤了'+lost+'，请核对正文。已保留写入前快照');
      direct.committed=true;
      const kind=direct.tool==='math'?'公式':'参考文献';
      const retained=result.ids.every(id=>written.html.includes(id));
      direct.lastId=retained && result.ids.at(-1);
      showToast(retained?'success':'info',kind+(direct.edit?'已更新':'已插入')+
        (retained?'，双击可修改':'，微信可能移除了编辑标记，请核对正文'));
    } finally { setBusy(false); }
  }
  function finishDirect() {
    const state=direct;
    direct=lastArticleHTML=null;
    isDialogOpen=false;
    dialogEl.style.setProperty('display','none','important');
    dialogEl.querySelector('.wx-source-dialog').hidden=false;
    if (state.key!==library.historyKey()) return;
    const body=state.body?.isConnected?state.body:window.ErbanInsert.editableBody();
    if (!body) return;
    const last=state.lastId && body.querySelector('[data-eb-id="'+state.lastId+'"]');
    const range=body.ownerDocument.createRange();
    if (last) {
      range.setStartAfter(last);
      range.collapse(true);
    } else if (!state.committed && state.range && body.contains(state.range.commonAncestorContainer)) {
      range.setStart(state.range.startContainer,state.range.startOffset);
      range.setEnd(state.range.endContainer,state.range.endOffset);
    } else return;
    body.focus({preventScroll:true});
    const selection=body.ownerDocument.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
  async function openEditor(tool, captured) {
    if (isDialogOpen || busy) return;
    var selection = captured || window.ErbanInsert.capture();
    if (!dialogEl) createEditorDialog();
    var opened = ++session;
    isDialogOpen = true;
    dialogEl.style.setProperty('display', 'flex', 'important');
    var textarea = getEl('wsrc-textarea');
    getEl('wsrc-searchbar').classList.remove('visible');
    getEl('wsrc-extra').hidden = true;
    getEl('wsrc-more').setAttribute('aria-expanded', 'false');
    getEl('wsrc-missing').hidden = true;
    getEl('wsrc-find-input').value = '';
    getEl('wsrc-replace-input').value = '';
    lastArticleHTML = null;
    lastSavedContent = '';
    textarea.value = '';
    textarea.dispatchEvent(new Event('input'));
    refreshControls();
    setStatus('info', '正在读取正文…');
    try {
      var html = await sendRequest('GET_CONTENT');
      if (opened !== session) return;
      textarea.value = utils.prepareLoadedHTML(html);
      lastArticleHTML = html;
      lastSavedContent = textarea.value;
      textarea.dispatchEvent(new Event('input'));
      refreshControls();
      setStatus('info', '已读取正文 · ' + html.length + ' 个源码字符');
      textarea.focus();
      textarea.setSelectionRange(0, 0);
      textarea.scrollTop = textarea.scrollLeft = 0;
      var at = window.ErbanInsert.locate(textarea.value,selection);
      if (at) textarea.setSelectionRange(at.start,at.end);
      selectedPlainText = selection?.text || '';
      if (['math','refs','template','check','history'].includes(tool)) publishingPanel.open(tool);
    } catch (err) {
      if (opened === session) setStatus('error', '读取失败：' + err.message);
    }
  }

  function closeEditor() {
    if (!isDialogOpen || busy) return;
    if (publishingPanel && publishingPanel.visible()) { publishingPanel.close(); return; }
    if (isDirty && !confirm('确定关闭？未应用的修改将丢失。')) return;
    publishingPanel.reset();
    session++;
    dialogEl.style.setProperty('display', 'none', 'important');
    isDialogOpen = isDirty = false;
    lastArticleHTML = sourceUndo = null;
  }

  async function applyChanges() {
    if (!isDialogOpen || busy || lastArticleHTML === null || publishingPanel.visible()) return;
    var textarea = getEl('wsrc-textarea');
    if (!isDirty) return setStatus('info', '没有待应用的修改');
    var html = utils.prepareArticleHTML(textarea.value);
    if (lastArticleHTML && !html.trim() && !confirm('当前源码为空，确定清空正文吗？')) return;
    setBusy(true);
    setStatus('info', '正在写入并复查正文…');
    try {
      var result = await writeArticle(html, lastArticleHTML, pendingCleanup);
      quickUndo = null;
      lastArticleHTML = result.html;
      var lost = window.ErbanCompose.lostFormatting(html,result.html);
      if (lost) {
        lastSavedContent = utils.prepareLoadedHTML(result.html);
        isDirty = textarea.value !== lastSavedContent;
        setStatus('error','微信已接收正文，但可能过滤了'+lost+'。已保留待应用源码，请导出并核对微信预览');
        return;
      }
      if (result.html !== html) {
        textarea.value = utils.prepareLoadedHTML(result.html);
        textarea.dispatchEvent(new Event('input'));
      }
      lastSavedContent = textarea.value;
      isDirty = false;
      pendingCleanup = '';
      if (!result.matches) setStatus('info', '微信返回的源码有差异，已显示读回结果，请核对后保存');
      else setStatus('success', result.guarded ? '已写入防回弹占位，请在微信保存并预览' : '已写入编辑器，请在微信保存并预览');
    } catch (err) {
      setStatus('error', err.message);
    } finally {
      setBusy(false);
    }
  }

  function toggleEditor() { isDialogOpen ? closeEditor() : openEditor(); }

  window.addEventListener('keydown', function (e) {
    if (!e.repeat && utils.isToggleShortcut(e)) {
      e.preventDefault();
      e.stopPropagation();
      toggleEditor();
    }
  }, true);

  // ============================================================
  //  Toast
  // ============================================================
  function showToast(type, msg, copyText, undo) {
    var previous = document.querySelector('.wx-source-toast');
    if (previous) previous.remove();
    var toast = document.createElement('div');
    toast.className = 'wx-source-toast ' + type;
    toast.dataset.ebTheme = window.ErbanTheme.current();
    toast.setAttribute('role', 'status');
    toast.textContent = msg;
    if (undo) {
      toast.classList.add('eb-format-done');
      const button=document.createElement('button');
      button.type='button';
      button.className='eb-undo-format';
      button.textContent='撤销';
      button.onmousedown=e=>e.preventDefault();
      button.onclick=()=>{ if (!busy && !isDialogOpen) { toast.remove(); undo(); } };
      toast.append(button);
    }
    if (copyText) {
      const field=document.createElement('input');
      field.readOnly=true;
      field.value=copyText;
      field.setAttribute('aria-label','可手动复制的上下标文字');
      field.onclick=()=>field.select();
      const copy=document.createElement('button');
      copy.type='button';
      copy.className='eb-copy-script';
      copy.textContent='复制字符';
      copy.onmousedown=e=>e.preventDefault();
      copy.onclick=async()=>{
        try {
          await navigator.clipboard.writeText(copyText);
          copy.textContent='已复制，可粘贴';
        } catch {
          field.focus();
          field.select();
          copy.textContent='按 '+shortcut+'+C 复制';
        }
      };
      toast.append(field,copy);
    }
    document.body.appendChild(toast);
    setTimeout(function () {
      toast.style.opacity = '0'; toast.style.transition = 'opacity 0.3s ease';
      setTimeout(function () { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 300);
    }, copyText ? 15000 : undo ? 8000 : type === 'success' ? 3200 : 5500);
  }

  // ============================================================
  //  Page leave protection
  // ============================================================
  window.addEventListener('beforeunload', function (e) {
    if (isDialogOpen && isDirty) { e.preventDefault(); e.returnValue = '有未应用的修改，确定离开吗？'; return e.returnValue; }
  });

  // ============================================================
  //  Toolbar
  // ============================================================
  function createButtons() {
    var group = document.createElement('div');
    group.className = 'wx-erban-actions';
    group.innerHTML = ui.brand;
    function button(className, symbol, label, hint, action) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = className;
      btn.innerHTML = icon(symbol);
      btn.append(label);
      btn.title = hint;
      btn.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        action();
      });
      group.appendChild(btn);
      return btn;
    }
    button('wx-template-btn', 'template', '结尾模板', '从月度 Top10 生成转载或原创结尾', function () { openEditor('template'); });
    button('wx-trim-end-btn', 'clean', '清理文末空行', '清理文末空段、换行和末图模板多余的底部间距，可撤销', function () { quickClean(false, false); });
    button('wx-guard-end-btn', 'guard', '防回弹', '保存后空行再现时使用。清理并加入带零宽字符的零高度段落', function () { quickClean(false, true); });
    button('wx-undo-end-btn', 'undo', '撤销清理', '恢复本页上一次清理前的正文', function () { quickClean(true); }).hidden = true;
    button('wx-edit-source-btn', 'code', '源码编辑', '编辑 HTML 源代码 (' + shortcut + '+Shift+E)', openEditor);
    window.ErbanTheme.mount(group);
    return group;
  }

  function mountToolbar() {
    if (toolbarButtons && toolbarButtons.isConnected && !toolbarButtons.classList.contains('wx-erban-floating')) return;
    var toolbar = document.getElementById('edui1');
    var nativeToolbar = document.getElementById('js_toolbar_0');
    if (!toolbarButtons) toolbarButtons = createButtons();
    if (toolbar && toolbar.offsetParent !== null) {
      var row = toolbar.querySelector('#erban-extra-tools');
      if (!row) {
        row = document.createElement('div');
        row.id = 'erban-extra-tools';
        var menu = document.getElementById('imageMenu_root');
        toolbar.insertBefore(row, menu && menu.parentNode === toolbar ? menu : null);
      }
      row.appendChild(toolbarButtons);
    } else if (nativeToolbar && nativeToolbar.offsetParent !== null) {
      nativeToolbar.appendChild(toolbarButtons);
    } else {
      return;
    }
    toolbarButtons.classList.remove('wx-erban-floating');
  }

  function injectButtonViaObserver() {
    mountToolbar();
    var scheduled = false;
    new MutationObserver(function () {
      if (scheduled || (toolbarButtons.isConnected && !toolbarButtons.classList.contains('wx-erban-floating'))) return;
      scheduled = true;
      requestAnimationFrame(function () {
        scheduled = false;
        mountToolbar();
      });
    }).observe(document.body, { childList: true, subtree: true });
    setTimeout(function () {
      if (toolbarButtons.isConnected) return;
      toolbarButtons.classList.add('wx-erban-floating');
      document.body.appendChild(toolbarButtons);
    }, 5000);
  }

  // ============================================================
  //  Keyboard Shortcut
  // ============================================================
  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (message.type === 'TOGGLE_EDITOR') { toggleEditor(); sendResponse({ success: true }); }
    else if (message.type === 'GET_STATUS') {
      sendResponse({ connected: true, dialogOpen: isDialogOpen, toolOpen: isDialogOpen && publishingPanel.visible(), direct: !!direct });
    }
  });

  // ============================================================
  //  Initialize
  // ============================================================
  console.log('[贰伴] ISOLATED world ready');
  injectButtonViaObserver();
  window.ErbanToolbar.start(openPageTool,showToast,function () { return busy || isDialogOpen; },verifyScript);
})();
