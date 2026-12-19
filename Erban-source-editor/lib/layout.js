// Preview sizes are logical CSS pixels. Only the outer viewing scale changes
// when the available space is smaller than the selected screen.
(function () {
  'use strict';
  const devices = Object.freeze({ 320:568, 360:800, 375:667, 390:844, 414:736, 430:932 });
  const key = 'erban.layout';
  const clamp = (value,min,max) => Math.max(min,Math.min(value,max));

  function preferences(data) {
    const width = n => Number.isInteger(n) && n > 0 ? n : 0;
    return {
      collapsed:data?.collapsed === true,
      device:devices[width(data?.device)] ? data.device : 390,
      full:data?.full === true,
      code:width(data?.code),
      tools:width(data?.tools)
    };
  }

  function paneSize(space,preferred,view) {
    const min = 282;
    const max = Math.max(min,space - (view === 'code' ? 318 : 350));
    const fallback = space * (view === 'code' ? .45 : .54);
    return { min, max, width:clamp(Math.round(preferred || fallback),min,max) };
  }

  function viewport(width,full,availableWidth,availableHeight) {
    const limit = full ? availableHeight / devices[width] : 1;
    const scale = Math.min(1,availableWidth / width,limit);
    return { width, height:full ? devices[width] : Math.floor(availableHeight/scale), scale };
  }

  function mount(dialog) {
    const toggles = dialog.querySelectorAll('.eb-collapse');
    const panels = [];
    let state = preferences();
    let touched = false;
    function save() {
      touched = true;
      chrome.storage.local.set({ [key]:{ ...state } }).catch(() => {
        // The layout remains usable in memory if the extension quota is full.
      });
    }
    function render() {
      dialog.classList.toggle('eb-collapsed',state.collapsed);
      for (const button of toggles) {
        button.title = state.collapsed ? '展开侧栏' : '收起侧栏';
        button.setAttribute('aria-label',button.title);
        button.setAttribute('aria-expanded',String(!state.collapsed));
      }
      for (const update of panels) update();
    }
    for (const button of toggles) {
      button.onclick = () => {
        state.collapsed = !state.collapsed;
        render();
        save();
      };
    }

    function bind(body,view) {
      const grip = body.querySelector('.eb-splitter');
      const host = body.querySelector('.eb-screen-host');
      const stage = host.firstElementChild;
      const device = body.querySelector('.eb-device');
      const full = body.querySelector('.eb-fit');
      let drag;
      for (const [w,h] of Object.entries(devices)) device.add(new Option(w + ' × ' + h,w));

      function setPane() {
        if (!body.clientWidth) return;
        const size = paneSize(body.clientWidth,state[view],view);
        body.style.setProperty('--eb-pane',size.width + 'px');
        grip.setAttribute('aria-valuemin',size.min);
        grip.setAttribute('aria-valuemax',size.max);
        grip.setAttribute('aria-valuenow',size.width);
        grip.setAttribute('aria-valuetext',size.width + ' 像素');
      }
      function fit() {
        if (!host.clientWidth || !host.clientHeight) return;
        const box = viewport(state.device,state.full,host.clientWidth,host.clientHeight);
        const changed = stage.offsetWidth !== box.width;
        const progress = changed && stage.scrollTop / Math.max(1,stage.scrollHeight - stage.clientHeight);
        stage.style.width = box.width + 'px';
        stage.style.height = box.height + 'px';
        stage.style.transform = 'translate(-50%,-50%) scale(' + box.scale + ')';
        device.title = '预览尺寸（CSS 像素） · 当前显示 ' + Math.round(box.scale*100) + '%';
        if (changed) stage.scrollTop = progress * (stage.scrollHeight - stage.clientHeight);
      }
      function resize(value) {
        state[view] = value === null ? 0 : paneSize(body.clientWidth,Math.max(1,value),view).width;
        setPane();
      }
      grip.onpointerdown = event => {
        if (event.button !== 0 || drag) return;
        event.preventDefault();
        grip.setPointerCapture(event.pointerId);
        drag = { id:event.pointerId, x:event.clientX, width:Number(grip.getAttribute('aria-valuenow')) };
        grip.classList.add('eb-dragging');
      };
      grip.onpointermove = event => {
        if (drag?.id !== event.pointerId) return;
        touched = true;
        resize(drag.width + drag.x - event.clientX);
      };
      grip.onlostpointercapture = () => {
        drag = null;
        grip.classList.remove('eb-dragging');
        save();
      };
      grip.ondblclick = () => { resize(null); save(); };
      grip.onkeydown = event => {
        const { min,max,width } = paneSize(body.clientWidth,state[view],view);
        const step = event.shiftKey ? 1 : 12;
        const requested = { ArrowLeft:width+step, ArrowRight:width-step, Home:min, End:max, Enter:null };
        if (!Object.hasOwn(requested,event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        resize(requested[event.key]);
        save();
      };
      device.onchange = () => {
        state.device = Number(device.value);
        render();
        save();
      };
      full.onclick = () => {
        state.full = !state.full;
        render();
        save();
      };
      panels.push(() => {
        device.value = String(state.device);
        full.setAttribute('aria-pressed',String(state.full));
        full.title = state.full ? '切回连续阅读' : '按所选手机宽高显示一整屏';
        setPane();
        fit();
      });
      new ResizeObserver(setPane).observe(body);
      new ResizeObserver(fit).observe(host);
    }
    bind(dialog.querySelector('.wx-source-body'),'code');
    bind(dialog.querySelector('.eb-columns'),'tools');
    render();
    chrome.storage.local.get(key).then(saved => {
      if (!touched) {
        state = preferences(saved[key]);
        render();
      }
    }).catch(() => {});
  }

  if (typeof module === 'object' && module.exports) module.exports = { devices, paneSize, viewport, preferences };
  else window.ErbanLayout = { mount };
})();
