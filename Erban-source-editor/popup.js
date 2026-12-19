/**
 * 贰伴 — popup.js
 */
(function () {
  'use strict';
  window.ErbanTheme.mount(document.body);

  var statusDot = document.getElementById('statusDot');
  var statusText = document.getElementById('statusText');
  var openBtn = document.getElementById('openEditorBtn');

  if (/Mac/.test(navigator.platform)) {
    document.querySelectorAll('kbd').forEach(function (key) {
      key.textContent = key.textContent.replace('Ctrl + H','⌘ + ⌥ + F').replace('Ctrl', '⌘');
    });
  }

  function setStatus(connected, dialogOpen, toolOpen, direct) {
    document.getElementById('actionText').textContent = direct ? '返回微信正文' : toolOpen ? '返回源码编辑器' :
      dialogOpen ? '关闭源码编辑器' : '打开源码编辑器';
    if (connected) {
      statusDot.className = 'status-dot connected';
      statusText.textContent = '已连接公众号';
      openBtn.disabled = false;
    } else {
      statusDot.className = 'status-dot disconnected';
      statusText.textContent = '请打开公众号编辑页';
      openBtn.disabled = true;
    }
  }

  function checkStatus() {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (!tabs[0] || !tabs[0].url || !tabs[0].url.includes('mp.weixin.qq.com')) {
        setStatus(false);
        return;
      }

      chrome.tabs.sendMessage(tabs[0].id, { type: 'GET_STATUS' }, function (response) {
        if (chrome.runtime.lastError) {
          setStatus(false);
          return;
        }
        setStatus(response?.connected, response?.dialogOpen, response?.toolOpen, response?.direct);
      });
    });
  }

  openBtn.addEventListener('click', function () {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      chrome.tabs.sendMessage(tabs[0].id, { type: 'TOGGLE_EDITOR' }).catch(function () {
        setStatus(false);
      });
      window.close();
    });
  });

  checkStatus();
})();
