/**
 * 贰伴 — MAIN world bridge for the WeChat article body.
 */
(function () {
  'use strict';

  if (window.__erban_bridge_loaded || !/appmsg_edit/.test(window.location.href)) return;
  window.__erban_bridge_loaded = true;

  function getArticleBody() {
    var excluded='#title,#js_title,#js_digest,#author,[name=title],.wx-source-overlay,[role=dialog],.edui-editor-toolbarbox';
    var pm = document.querySelector('#js_appmsg_editor .ProseMirror, #edui1 .ProseMirror');
    if (pm?.closest?.(excluded)) pm=null;
    if (!pm) {
      var targets='#js_appmsg_editor [contenteditable="true"],#edui1 [contenteditable="true"],#ueditor_0[contenteditable="true"],.edui-body-container[contenteditable="true"],.ProseMirror[contenteditable="true"]';
      var candidates=Array.from(document.querySelectorAll(targets)).filter(el=>!el.closest(excluded));
      if (candidates.length===1) pm=candidates[0];
    }
    if (pm) return pm;
    var iframe = document.getElementById('ueditor_0') || document.querySelector('iframe[id^="ueditor_"],#js_appmsg_editor iframe,#edui1 iframe,.edui-editor-iframeholder iframe');
    if (iframe && iframe.contentDocument && iframe.contentDocument.body) {
      var doc=iframe.contentDocument;
      if (doc.body.isContentEditable || doc.designMode==='on') return doc.body;
      var host=doc.querySelector('.ProseMirror[contenteditable="true"],[contenteditable="true"]');
      if (host) return host;
    }
    var body = document.querySelector('#js_content[contenteditable="true"], #js_editor[contenteditable="true"]');
    if (!body) throw new Error('未找到正文编辑区，请等待文章加载完成后重试');
    return body;
  }

  function invoke(apiName, params) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        reject(new Error('微信编辑器响应超时，请核对正文后再试'));
      }, 4000);
      function fail(err) {
        clearTimeout(timer);
        reject(new Error(err && (err.message || err.errMsg) || (typeof err === 'string' && err) || '微信编辑器操作失败'));
      }
      var request = {
        apiName: apiName,
        sucCb: function (result) {
          clearTimeout(timer);
          if (result === false || (result && result.success === false)) return fail(result);
          resolve(result);
        },
        errCb: fail
      };
      if (params) request.apiParam = params;
      try { window.__MP_Editor_JSAPI__.invoke(request); } catch (err) { fail(err); }
    });
  }

  async function getEditorContent() {
    if (!window.__MP_Editor_JSAPI__) return getArticleBody().innerHTML;
    var res = await invoke('mp_editor_get_content');
    if (typeof res === 'string') return res;
    if (res && typeof res.content === 'string') return res.content;
    if (res && typeof res.html === 'string') return res.html;
    throw new Error('微信未返回可识别的正文');
  }

  async function setEditorContent(html, expected) {
    if (typeof html !== 'string') throw new Error('正文格式无效');
    if (typeof expected === 'string' && await getEditorContent() !== expected) {
      throw new Error('正文已变动，请先备份当前修改，再重新打开文章');
    }
    if (window.__MP_Editor_JSAPI__) {
      await invoke('mp_editor_set_content', { content: html });
      return;
    }
    var body = getArticleBody();
    body.innerHTML = html;
    body.dispatchEvent(new Event('input', { bubbles: true }));
    body.dispatchEvent(new Event('change', { bubbles: true }));
  }

  window.addEventListener('wx-source-editor-req', async function (e) {
    var detail = e.detail;
    if (!detail || !detail.requestId) return;
    var type = detail.type === 'GET_CONTENT' ? 'CONTENT_RESULT' : 'SET_RESULT';
    var data = { success: true };
    try {
      if (detail.type === 'GET_CONTENT') data.html = await getEditorContent();
      else if (detail.type === 'SET_CONTENT') await setEditorContent(detail.html, detail.expected);
      else return;
    } catch (err) {
      data = { success: false, error: err.message || String(err) };
    }
    window.dispatchEvent(new CustomEvent('wx-source-editor-resp', {
      detail: { type: type, requestId: detail.requestId, data: data }
    }));
  });
})();
