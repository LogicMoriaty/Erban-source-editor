(function () {
  'use strict';
  const ui = window.ErbanUI;
  const icon = ui.icon;
  const library = window.ErbanLibrary;
  const pub = window.ErbanPublishing;
  const repair = window.ErbanRepair;
  const u = window.ErbanEditorUtils;

  window.createErbanPanel = function (dialog, actions) {
    const panel = document.createElement('div');
    panel.className = 'eb-workbench';
    panel.hidden = true;
    panel.innerHTML = [
      '<div class="eb-sheet" role="dialog" aria-modal="true" aria-label="贰伴编辑工具">',
      '<header class="wx-source-header">' + ui.nav(false) + '</header>',
      '<div class="eb-topbar">' + ui.collapse + '<h2 id="eb-heading">结尾模板</h2>',
      '<button id="eb-open-native" hidden>微信模板库' + icon('external') + '</button>',
      '<button id="eb-expand" aria-pressed="false">' + icon('phone') + '<span>预览</span></button>',
      '<button class="wx-source-btn-close" id="eb-dismiss" aria-label="返回源码">' + icon('close') + '</button></div>',
      '<div class="eb-columns"><div class="eb-controls">',
      '<div id="eb-template">',
      '<label for="eb-templates">选择模板</label>',
      '<div class="eb-row"><div class="eb-select">' + icon('stack') + '<select id="eb-templates"></select>' + icon('down') + '</div>',
      '<button id="eb-refresh" class="wx-source-btn" aria-label="重新读取模板" title="重新读取模板">' + icon('refresh') + '</button></div>',
      '<p class="eb-hint" id="eb-library-hint"></p>',
      '<details id="eb-manage"><summary>' + icon('next') + '导入与管理模板</summary>',
      '<div class="eb-row"><input id="eb-template-name" aria-label="模板名称" placeholder="模板名，如 12 月 Top10" maxlength="60"><button id="eb-file-btn" class="wx-source-btn">选文件</button></div>',
      '<input type="file" id="eb-file" accept=".html,.htm,.txt" hidden>',
      '<textarea id="eb-paste" aria-label="模板 HTML" rows="3" placeholder="粘贴模板 HTML，留空则保存当前选中的模板"></textarea>',
      '<div class="eb-row"><button id="eb-save-template" class="wx-source-btn">保存到本机</button><button id="eb-remove-template" class="wx-source-btn" hidden>移除所选模板</button></div></details>',
      '<div id="eb-fields"><div class="eb-field-title" id="eb-mode-label">文章类型</div>',
      '<div class="eb-types" role="group" aria-labelledby="eb-mode-label">',
      '<button id="eb-reprint" aria-label="转载">' + icon('reprint') + '<span>转载<small>保留转载声明</small></span></button>',
      '<button id="eb-original" aria-label="原创">' + icon('pen') + '<span>原创<small>只需编辑署名</small></span></button></div>',
      '<label for="eb-editor">编辑署名</label><div class="eb-input">' + icon('user') + '<input id="eb-editor" placeholder="填写编辑姓名" maxlength="80" required></div>',
      '<div id="eb-source-fields"><label for="eb-source">来源 <small>选填</small></label><div class="eb-input">' + icon('link') + '<input id="eb-source" placeholder="原公众号或来源名称" maxlength="200"></div>',
      '<label for="eb-qr">来源二维码 <small>选填</small></label><div id="eb-qr-box" class="eb-row">' + icon('qr') + '<input id="eb-qr" placeholder="粘贴图片或 HTTPS 地址"><button class="wx-source-btn" id="eb-qr-btn">选图片</button></div>',
      '<input type="file" id="eb-qr-file" accept="image/png,image/jpeg,image/webp" hidden><p id="eb-qr-note" class="eb-hint"></p></div>',
      '<p class="eb-hint" id="eb-type-note"></p></div></div>',
      '<div id="eb-check" hidden><div class="eb-check-tabs" role="group" aria-label="体检类型">',
      '<button id="eb-basic" aria-pressed="true">常规检查</button><button id="eb-rules" aria-pressed="false">转载规范</button></div>',
      '<div id="eb-general"><p class="eb-hint">点击问题定位源码。仅检查本地内容。</p><div id="eb-issues"></div></div>',
      '<div id="eb-audit" hidden><div class="eb-row"><strong id="eb-count"></strong><button id="eb-all"></button></div>',
      '<p class="eb-hint" id="eb-coverage"></p>',
      '<div class="eb-row" id="eb-picks" hidden><select id="eb-pick-kind" aria-label="按问题类型勾选"></select>',
      '<button id="eb-fix-all" class="wx-source-btn" title="一键修复全部确定性排版问题"></button></div>',
      '<div id="eb-report"></div></div></div>',
      '<div id="eb-history" hidden><div class="eb-row"><h3>正文快照</h3><button id="eb-snapshot" class="wx-source-btn">' + icon('plus') + '保存当前版本</button></div><p id="eb-history-note" class="eb-hint"></p><div id="eb-versions"></div></div>',
      '</div><div class="eb-sample">' + ui.preview('结尾预览',false) + '</div>' + ui.splitter + '</div>',
      '<footer><span id="eb-message" role="status"></span><button id="eb-clear-picks" hidden>清空勾选</button>',
      '<button id="eb-back" class="wx-source-btn wx-source-btn-cancel">返回源码</button>',
      '<button id="eb-fix-selected" class="wx-source-btn wx-source-btn-apply" hidden disabled>修复所选</button>',
      '<button id="eb-confirm" class="wx-source-btn wx-source-btn-apply">插入文末</button></footer>',
      '</div>'
    ].join('');
    dialog.appendChild(panel);
    const el = id => panel.querySelector('#eb-' + id);
    const caption = panel.querySelector('.eb-caption');
    caption.insertAdjacentHTML('afterbegin','<div id="eb-compare" role="group" aria-label="对比排版" hidden>' +
      '<button id="eb-before" aria-pressed="true">原稿</button><button id="eb-after" aria-pressed="false">修复后</button></div>');
    const proof = document.createElement('div');
    proof.className = 'wx-source-preview-content';
    proof.id = 'eb-proof';
    proof.hidden = true;
    proof.onclick = event => event.preventDefault();
    el('result').after(proof);
    function expandPreview(expanded) {
      panel.classList.toggle('eb-show-preview', expanded);
      el('expand').setAttribute('aria-pressed', String(expanded));
      el('expand').querySelector('span').textContent = expanded ? '返回' : '预览';
    }
    el('expand').onclick = () => expandPreview(!panel.classList.contains('eb-show-preview'));
    let page, mode, candidates, current, replacing, restored, picture, openedSource;
    const roles = new Map();
    const picked = new Set();
    let fixes = [], prepared;
    let reprintCheck = false, showAll = false, cutoff, report, auditTimer;
    let revision = 0;
    const hint = (text, error) => {
      el('message').textContent = text;
      el('message').classList.toggle('eb-error', !!error);
    };
    function preview(html) {
      el('result').innerHTML = u.preparePreviewHTML(html);
    }
    const composer = window.createErbanComposer(panel,{
      preview,hint,confirm:el('confirm'),selection:actions.selection,visible:()=>!panel.hidden
    });
    el('result').onclick = event => event.preventDefault();
    function close() {
      if (actions.direct() && !actions.editable()) return;
      revision++;
      clearTimeout(auditTimer);
      resetProof();
      panel.hidden = true;
      dialog.querySelector('.wx-source-dialog').hidden = false;
      el('result').replaceChildren();
      if (actions.direct()) { reset(); actions.finish(); }
      else actions.focus();
    }
    function reset() {
      if (openedSource === undefined) return;
      composer.reset();
      roles.clear();
      picked.clear();
      fixes = [];
      report = null;
      revision++;
      openedSource = current = candidates = restored = undefined;
      el('source').value = el('editor').value = el('qr').value = el('paste').value = '';
      clearQR();
    }
    function options(demo) {
      return { mode, editor:el('editor').value.trim() || (demo ? '待填写' : ''),
        source:el('source').value, qr:picture || el('qr').value };
    }
    function draw() {
      el('fields').hidden = !current || !!current.model.general;
      if (current?.model.general) {
        el('confirm').disabled = false;
        el('confirm').textContent = '追加到文末';
        preview(current.model.html);
        hint('普通模板会原样追加，已有的结尾会保留。');
        return;
      }
      const original = mode === 'original';
      el('source-fields').hidden = original;
      el('reprint').disabled = !current?.model.reprint;
      el('reprint').setAttribute('aria-pressed', String(!original));
      el('original').setAttribute('aria-pressed', String(original));
      el('type-note').textContent = original ? '已去掉来源、二维码和转载声明。' : '';
      el('confirm').disabled = !current;
      el('confirm').textContent = replacing ? '替换已有结尾' : '插入文末';
      if (!current) {
        el('result').innerHTML = '<div class="eb-empty">' + icon('template') + '选择模板后在这里预览</div>';
        hint('请先选择或导入模板。');
        return;
      }
      try {
        preview(pub.renderFooter(current.model, options(true)));
        hint(replacing ? '仅替换已识别的 Top10 结尾。' : '插入后可在源码中确认，再点「应用」。');
      } catch (err) {
        el('result').textContent = '';
        el('confirm').disabled = true;
        hint(err.message, true);
      }
    }
    function choose() {
      current = candidates[Number(el('templates').value)];
      mode = current && !current.model.reprint ? 'original' : 'reprint';
      el('remove-template').hidden = current?.origin !== '本机';
      el('template-name').value = current?.name || '';
      panel.querySelector('.eb-scroll').scrollTop = 0;
      draw();
    }
    async function reload(preferred) {
      const stamp = ++revision;
      const existing = current;
      const previousMode = mode;
      const platform = library.scan();
      const local = await library.savedTemplates();
      if (stamp !== revision) return;
      candidates = platform.slice();
      replacing = false;
      try {
        const model = pub.parseTemplate(openedSource);
        candidates.push({ name:'当前文章的 Top10', origin:'正文', model });
        replacing = true;
      } catch (_) { /* The article may not yet have an ending. */ }
      for (const item of local) {
        try { candidates.push({ name:item.name, origin:'本机', model:pub.parseLibraryItem(item.html) }); }
        catch (_) { /* Ignore an incompatible older entry. */ }
      }
      const select = el('templates');
      select.replaceChildren();
      if (!candidates.length) select.add(new Option('未读取到完整模板', ''));
      candidates.forEach((item,i) => select.add(new Option(item.origin + ' · ' + item.name, String(i))));
      const idx = candidates.findIndex(c => preferred ? c.name === preferred && c.origin === '本机' : c.origin === '正文');
      const keep = existing && !preferred ? candidates.findIndex(c => c.name === existing.name && c.origin === existing.origin) : -1;
      select.selectedIndex = keep >= 0 ? keep : Math.max(0, idx);
      el('library-hint').textContent = candidates.length ? '' : '在微信模板库中预览模板后重新读取，或导入本地模板。';
      el('manage').open = !candidates.length;
      choose();
      if (keep >= 0 && previousMode === 'original') { mode = previousMode; draw(); }
    }
    function run(fn) {
      return async function () {
        try { await fn(); } catch (err) { hint(err.message, true); }
      };
    }
    el('refresh').onclick = run(async () => {
      await reload();
      const count = candidates.filter(item => item.origin === '微信模板库').length;
      hint(count ? '已读取 ' + count + ' 份微信模板。' : '请在微信模板库中打开完整预览后重试。');
    });
    el('open-native').onclick = () => {
      const button = library.nativeButton();
      if (!button || actions.dirty()) return hint('请先返回公众号工具栏打开模板库', true);
      close();
      actions.leave();
      button.click();
    };
    el('templates').onchange = choose;
    el('file-btn').onclick = () => el('file').click();
    el('file').onchange = run(async () => {
      const file = el('file').files[0];
      if (!file) return;
      if (!u.isSupportedImportFile(file) || file.size > 1500000) throw new Error('请选择 1.5 MB 以内的 HTML 或 TXT 文件');
      el('paste').value = await file.text();
      el('template-name').value = file.name.replace(/\.[^.]+$/, '');
      el('file').value = '';
      hint('已读取文件，点击「保存到本机」加入模板库。');
    });
    el('save-template').onclick = run(async () => {
      const name = el('template-name').value.trim();
      if (!name) throw new Error('请填写模板名称');
      const raw = el('paste').value.trim();
      const model = raw ? pub.parseLibraryItem(raw) : current?.model;
      if (!model) throw new Error('请选择模板、导入文件或粘贴 HTML');
      if ((await library.savedTemplates()).some(t => t.name === name) && !confirm('覆盖本机同名模板？')) return;
      await library.saveTemplate(name, model);
      el('paste').value = '';
      await reload(name);
      hint('已保存到本机，微信模板库保持不变。');
    });
    el('remove-template').onclick = run(async () => {
      if (current?.origin !== '本机' || !confirm('移除本机模板「' + current.name + '」？')) return;
      await library.removeTemplate(current.name);
      await reload();
    });
    el('reprint').onclick = () => { mode = 'reprint'; draw(); };
    el('original').onclick = () => { mode = 'original'; draw(); };
    el('source').oninput = el('editor').oninput = draw;
    function clearQR() {
      picture = '';
      el('qr-note').textContent = '';
      el('qr').placeholder = '粘贴图片或 HTTPS 地址';
      el('qr-btn').innerHTML = icon('image') + '选图片';
    }
    el('qr').oninput = () => { clearQR(); draw(); };
    function usePicture(file) {
      if (!file) return;
      if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 512000) {
        hint('请选择 500 KB 以内的 PNG、JPG 或 WebP 图片', true);
        return;
      }
      const stamp = revision;
      const reader = new FileReader();
      reader.onload = () => {
        if (stamp !== revision) return;
        picture = reader.result;
        el('qr').value = '';
        el('qr').placeholder = file.name;
        el('qr-btn').textContent = '移除';
        el('qr-note').textContent = '本地图片以数据地址嵌入，微信可能过滤。发布前请用手机核对，推荐使用微信素材地址。';
        draw();
      };
      reader.onerror = () => hint('二维码文件读取失败', true);
      reader.readAsDataURL(file);
    }
    el('qr-btn').onclick = () => {
      if (picture) { clearQR(); draw(); }
      else el('qr-file').click();
    };
    el('qr-file').onchange = () => { usePicture(el('qr-file').files[0]); el('qr-file').value = ''; };
    el('qr').onpaste = event => {
      const template = document.createElement('template');
      template.innerHTML = event.clipboardData.getData('text/html');
      const img = template.content.querySelector('img');
      const url = img?.dataset.src || img?.getAttribute('src');
      if (url?.startsWith('https://')) {
        event.preventDefault();
        clearQR();
        el('qr').value = url;
        draw();
      } else if (event.clipboardData.files.length) {
        event.preventDefault();
        usePicture(event.clipboardData.files[0]);
      }
    };

    function listButton(container, title, subtitle, onClick) {
      const button = document.createElement('button');
      button.className = 'eb-item';
      button.innerHTML = icon(container.id === 'eb-issues' ? 'info' : 'history');
      const name = document.createElement('span');
      name.textContent = title;
      const note = document.createElement('small');
      note.textContent = subtitle;
      name.append(note);
      button.append(name);
      button.insertAdjacentHTML('beforeend', icon('next'));
      button.onclick = onClick;
      container.append(button);
      return button;
    }
    function generalCheck() {
      const issues = pub.inspectArticle(openedSource);
      el('issues').replaceChildren();
      if (!issues.length) el('issues').innerHTML = '<div class="eb-empty">' + icon('ok') + '<strong>未发现常见排版问题</strong>发布前请用手机核对。</div>';
      for (const issue of issues) {
        const line = openedSource.slice(0,issue.start).split('\n').length;
        listButton(el('issues'), issue.label, '第 ' + line + ' 行', () => {
          close();
          actions.locate(issue.start,issue.end);
        });
      }
      preview(openedSource);
      hint(issues.length ? '发现 ' + issues.length + ' 处需要核对的内容' : '已检查占位文字、图片、链接和排版间距。');
    }
    const repairHint = '仅修复可勾选项，修改可撤销。点击「应用」后写入微信。';
    function showProof(on) {
      proof.hidden = !on;
      el('result').hidden = on;
      el('before').setAttribute('aria-pressed',String(!on));
      el('after').setAttribute('aria-pressed',String(on));
      if (on) {
        hint('正在预览'+(picked.size ? '所选 ' : '全部 ')+prepared.count+' 项修复，源码未改动。');
        const target = proof.querySelector('[data-eb-source="'+prepared.position+'"]');
        target?.scrollIntoView({block:'nearest'});
      } else if (prepared) hint(repairHint);
    }
    function resetProof() {
      showProof(false);
      prepared = null;
      proof.replaceChildren();
      el('compare').hidden = true;
    }
    function syncPicks() {
      resetProof();
      el('compare').hidden = !fixes.length;
      el('after').title = picked.size ? '仅预览勾选的修复' : '预览全部可修复项';
      const n = picked.size;
      el('fix-all').disabled = n > 0;
      el('fix-selected').hidden = !fixes.length;
      el('fix-selected').disabled = !n;
      el('fix-selected').textContent = '修复所选' + (n ? ' ('+n+')' : '');
      el('clear-picks').hidden = !n;
      for (const card of el('report').children) {
        const group = card.querySelector('.eb-pick-row');
        if (!group) continue;
        const boxes = card.querySelectorAll('[data-fix]');
        let count = 0;
        for (const box of boxes) {
          box.checked = picked.has(box.dataset.fix);
          if (box.checked) count++;
        }
        group.checked = count === boxes.length;
        group.indeterminate = count > 0 && !group.checked;
        card.classList.toggle('eb-picked',count > 0);
      }
    }
    function pick(items,checked) {
      for (const item of items) {
        if (checked) picked.add(item.id);
        else picked.delete(item.id);
      }
      syncPicks();
    }
    el('clear-picks').onclick = () => { picked.clear(); syncPicks(); };
    el('pick-kind').onchange = function () {
      pick(fixes.filter(f=>f.kind === this.value),true);
      this.value = '';
    };
    function tick(items,name) {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.setAttribute('aria-label',name);
      box.onchange = () => pick(items,box.checked);
      return box;
    }
    function drawReport() {
      const { rows,skipped } = report;
      const flagged = rows.filter(r => r.issues.length || r.uncertain);
      const width = panel.querySelector('.eb-device').value;
      const notes = ['按 ' + width + 'px 宽检查'];
      if (cutoff < openedSource.length) notes.push('已排除 Top10 结尾');
      if (skipped) notes.push(skipped + ' 处复杂图文需人工复核');
      el('coverage').textContent = notes.join(' · ');
      el('count').textContent = '检查 ' + rows.filter(r => r.role !== 'skip').length + ' 段，' + flagged.length + ' 段待核对';
      el('all').textContent = showAll ? '仅看提示' : '全部段落';
      el('all').hidden = !rows.length;
      const list = el('report');
      list.replaceChildren();
      const byRow = new Map(), totals = new Map();
      for (const fix of fixes) {
        if (!byRow.has(fix.start)) byRow.set(fix.start,new Map());
        byRow.get(fix.start).set(fix.index,fix);
        totals.set(fix.kind,(totals.get(fix.kind)||0)+1);
      }
      el('picks').hidden = !fixes.length;
      el('fix-all').textContent = '一键修复全部 (' + fixes.length + ')';
      el('pick-kind').replaceChildren(new Option('按问题勾选',''));
      for (const [key,name] of Object.entries(repair.labels)) {
        if (totals.has(key)) el('pick-kind').add(new Option(name+' · '+totals.get(key)+' 项',key));
      }
      if (!rows.length || (!showAll && !flagged.length)) {
        const empty = document.createElement('div');
        empty.className = 'eb-empty';
        empty.innerHTML = rows.length ? icon('ok') + '所检段落符合转载规范' : icon('info') + '没有可检查的正文段落';
        list.appendChild(empty);
      }
      const lines = openedSource.split('\n');
      let line = 1, next = lines[0].length + 1;
      for (const row of (showAll ? rows : flagged)) {
        while (row.start >= next && line < lines.length) next += lines[line++].length + 1;
        const card = document.createElement('div');
        card.className = 'eb-rule-card';
        const type = document.createElement('select');
        type.setAttribute('aria-label','第 ' + line + ' 行的段落类型');
        if (row.uncertain) type.add(new Option('疑似' + window.ErbanReprint.labels[row.role],'auto'));
        for (const [key,name] of Object.entries(window.ErbanReprint.labels)) {
          if (key === 'skip' || row.image === (key === 'image')) type.add(new Option(name,key));
        }
        if (roles.has(row.start)) type.add(new Option('自动识别','auto'));
        type.value = row.uncertain ? 'auto' : row.role;
        type.onchange = () => {
          for (const fix of fixes) if (fix.start === row.start) picked.delete(fix.id);
          if (type.value === 'auto') roles.delete(row.start);
          else roles.set(row.start,type.value);
          report = null;
          measure();
        };
        const jump = document.createElement('button');
        jump.className = 'eb-rule-jump';
        jump.title = '定位到源码';
        const title = document.createElement('span');
        title.textContent = row.text.slice(0,80);
        const lineNo = document.createElement('small');
        lineNo.textContent = '第 ' + line + ' 行';
        jump.append(title,lineNo);
        jump.onclick = () => { close(); actions.locate(row.start,row.end); };
        const summary = document.createElement('div');
        summary.className = 'eb-rule-title';
        const items = byRow.get(row.start);
        if (items) {
          const group = tick([...items.values()],'勾选第 '+line+' 行的全部可修复项');
          group.className = 'eb-pick-row';
          group.title = '勾选本段全部可修复项';
          summary.append(group);
        }
        summary.append(type,jump);
        card.appendChild(summary);
        const manual = [];
        row.issues.forEach((text,index) => {
          const fix = items?.get(index);
          if (!fix) { manual.push(text); return; }
          const label = document.createElement('label');
          label.className = 'eb-difference';
          const box = tick([fix],'第 '+line+' 行，'+text);
          box.dataset.fix = fix.id;
          box.dataset.kind = fix.kind;
          label.append(box,text);
          card.append(label);
        });
        if (manual.length || row.uncertain || !row.issues.length) {
          const note = document.createElement('div');
          note.className = 'eb-hint';
          if (row.uncertain) manual.unshift('请先确认段落类型');
          else if (manual.length) manual.unshift('手动核对');
          note.textContent = manual.join(' · ') || (row.role === 'skip' ? '已跳过' : '符合规范');
          card.append(note);
        }
        list.appendChild(card);
      }
      syncPicks();
      hint(fixes.length ? repairHint : '点击段落定位源码，疑似类型需先确认。');
    }
    function inspectPreview(view,end,types) {
      const original = el('result');
      const active = original.hidden ? proof : original;
      panel.classList.add('eb-measure');
      try {
        active.hidden = true;
        view.hidden = false;
        return window.ErbanReprint.inspect(view,end,types);
      } finally {
        view.hidden = true;
        active.hidden = false;
        panel.classList.remove('eb-measure');
      }
    }
    function measure() {
      if (panel.hidden || page !== 'check' || !reprintCheck) return;
      if (cutoff === null) {
        el('count').textContent = '正文标签未配对';
        el('coverage').textContent = '请先在常规检查中核对源码结构。';
        el('all').hidden = true;
        el('report').replaceChildren();
        return hint('无法可靠识别段落，已暂停检查。',true);
      }
      // Temporarily lay out the preview even when a narrow screen shows only the form.
      panel.style.setProperty('--eb-measure-width',panel.querySelector('.eb-device').value + 'px');
      const previous = report;
      report = inspectPreview(el('result'),cutoff,roles);
      if (previous && previous.width === panel.querySelector('.eb-device').value &&
          JSON.stringify(previous.rows) === JSON.stringify(report.rows) && previous.skipped === report.skipped) {
        report = previous;
        return;
      }
      report.width = panel.querySelector('.eb-device').value;
      fixes = repair.plan(openedSource,report.rows);
      const ids = new Set(fixes.map(f=>f.id));
      for (const id of picked) if (!ids.has(id)) picked.delete(id);
      drawReport();
    }
    function check() {
      resetProof();
      report = null;
      picked.clear();
      fixes = [];
      el('picks').hidden = el('fix-selected').hidden = el('clear-picks').hidden = true;
      el('basic').setAttribute('aria-pressed',String(!reprintCheck));
      el('rules').setAttribute('aria-pressed',String(reprintCheck));
      el('general').hidden = reprintCheck;
      el('audit').hidden = !reprintCheck;
      if (!reprintCheck) return generalCheck();
      cutoff = pub.bodyEnd(openedSource);
      el('result').innerHTML = pub.mappedPreview(openedSource);
      measure();
    }
    el('basic').onclick = () => { reprintCheck = false; check(); };
    el('rules').onclick = () => { reprintCheck = true; check(); };
    el('all').onclick = () => { showAll = !showAll; drawReport(); };
    function remap(map,translate) {
      return new Map([...map].map(([start,value])=>[translate(start),value]));
    }
    function prepareRepairs(all) {
      if (openedSource !== actions.source() || !actions.editable() || page !== 'check' || !reprintCheck) {
        throw new Error('正文状态已变化，请重新打开工具');
      }
      const previous = report;
      measure();
      if (previous !== report) throw new Error('排版测量结果已更新，请核对当前勾选项');
      if ((all && picked.size) || (!all && !picked.size)) throw new Error('请核对当前勾选项');
      if (prepared) return prepared;
      const items = fixes.filter(f=>all || picked.has(f.id));
      if (!items.length) throw new Error('没有可修复项');
      let result = repair.apply(openedSource,items);
      let nextRoles = remap(roles,result.translate);
      const first = result.translate(items[0].start);
      let position = first;
      // Font size and indent can change wrapping. Recheck only affected rows.
      // In selective mode never introduce a rule that was not checked.
      const resized = new Set(items.filter(f=>f.kind === 'size' || f.kind === 'indent').map(f=>result.translate(f.start)));
      if (resized.size && (all || items.some(f=>f.kind === 'align' || f.kind === 'line'))) {
        const selected = new Set(items.map(f=>result.translate(f.start)+'-'+f.kind));
        proof.innerHTML = pub.mappedPreview(result.html);
        const after = inspectPreview(proof,pub.bodyEnd(result.html),nextRoles);
        const extra = repair.plan(result.html,after.rows).filter(f=>resized.has(f.start) &&
          (f.kind === 'align' || f.kind === 'line') && (all || selected.has(f.id)));
        if (extra.length) {
          result = repair.apply(result.html,extra);
          nextRoles = remap(nextRoles,result.translate);
          position = result.translate(first);
        }
      }
      prepared = {html:result.html,nextRoles,position,count:items.length};
      return prepared;
    }
    el('before').onclick = () => showProof(false);
    el('after').onclick = run(()=>{
      const cached = prepared;
      const draft = prepareRepairs(!picked.size);
      if (draft !== cached) proof.innerHTML = pub.mappedPreview(draft.html);
      showProof(true);
    });
    function fixReport(all) {
      const draft = prepareRepairs(all);
      close();
      actions.repair(draft.html,'已修复 '+draft.count+' 项排版问题，可撤销');
      openedSource = draft.html;
      for (const [start,role] of draft.nextRoles) roles.set(start,role);
      actions.locate(draft.position,draft.position);
    }
    el('fix-all').onclick = run(()=>fixReport(true));
    el('fix-selected').onclick = run(()=>fixReport(false));
    panel.addEventListener('change',event => {
      if (event.target.matches('.eb-device')) measure();
    });
    el('result').addEventListener('load', event => {
      if (page !== 'check' || !reprintCheck || event.target.tagName !== 'IMG') return;
      clearTimeout(auditTimer);
      auditTimer = setTimeout(measure,120);
    },true);
    async function history(stamp) {
      const key = library.historyKey();
      const list = await library.history(key);
      if (stamp !== revision) return;
      el('history-note').textContent = (key ? '快照仅保存在本机浏览器。' : '缺少稳定草稿编号，快照仅保留到页面刷新。') +
        '最多 10 份，写入前自动备份。';
      el('versions').replaceChildren();
      el('confirm').textContent = '恢复到源码';
      el('confirm').disabled = !list.length;
      restored = null;
      list.forEach(item => {
        const button = listButton(el('versions'), item.label, new Date(item.time).toLocaleString('zh-CN') + ' · ' + item.html.length + ' 字符', () => {
          el('versions').querySelectorAll('button').forEach(btn => btn.classList.toggle('active', btn === button));
          restored = item;
          preview(item.html);
          panel.querySelector('.eb-scroll').scrollTop = 0;
          hint('恢复后可撤销，点击「应用」才会写入微信。');
        });
      });
      if (list.length) el('versions').firstChild.click();
      else {
        el('versions').innerHTML = '<div class="eb-empty">' + icon('history') + '<strong>还没有历史版本</strong>写入前会自动保存一份。</div>';
        preview(openedSource);
        hint('当前预览显示的是未恢复前的正文。');
      }
    }
    el('snapshot').onclick = run(async () => {
      const stamp = revision;
      await library.snapshot(openedSource, '手动保存');
      if (stamp === revision) await history(stamp);
    });
    el('confirm').onclick = run(async () => {
      if (openedSource !== actions.source() || !actions.editable()) throw new Error('正文状态已变化，请重新打开工具');
      if (page === 'math' || page === 'refs') {
        const result = composer.insert(openedSource);
        if (actions.direct()) {
          const sheet=panel.querySelector('.eb-sheet');
          sheet.inert=true;
          hint('正在写入微信正文…');
          try { await actions.commit(result); } finally { sheet.inert=false; }
          close();
          return;
        }
        close();
        actions.repair(result.html,page==='math'?'已插入公式，可撤销':'已插入参考文献，可撤销');
        actions.locate(result.start,result.end);
      } else if (page === 'history' && restored) {
        close();
        actions.replace(restored.html, '已恢复历史版本');
      } else if (page === 'template' && current) {
        const general = current.model.general;
        const footer = general ? current.model.html : pub.renderFooter(current.model, options(false));
        const result = general ? pub.appendSnippet(openedSource, u.formatSourceHTML(footer)) :
          pub.insertFooter(openedSource, u.formatSourceHTML(footer), replacing);
        close();
        actions.replace(result, general ? '已追加模板' : replacing ? '已替换结尾模板' : '已插入结尾模板', 'footer');
      }
    });
    async function open(next) {
      const direct=actions.direct();
      if (direct && next!==direct.tool) return;
      if (next === 'code') { close(); return; }
      resetProof();
      if (panel.hidden && openedSource !== actions.source()) {
        reset();
        openedSource = actions.source();
        clearQR();
      }
      const stamp = ++revision;
      page = next;
      expandPreview(false);
      el('heading').textContent = { math:'数学公式', refs:'参考文献', template:'结尾模板', check:'排版体检', history:'历史版本' }[page];
      if (direct) el('heading').textContent=(direct.edit?'编辑':'插入')+el('heading').textContent;
      el('back').textContent=direct?'取消':'返回源码';
      el('dismiss').setAttribute('aria-label',el('back').textContent);
      el('open-native').hidden = page !== 'template' || !library.nativeButton() || actions.dirty();
      dialog.querySelector('.wx-source-dialog').hidden = true;
      panel.hidden = false;
      panel.querySelectorAll('[data-page]').forEach(btn => {
        btn.hidden=!!direct && btn.dataset.page!==page;
        btn.classList.toggle('active', btn.dataset.page === page);
        if (btn.dataset.page === page) btn.setAttribute('aria-current','page');
        else btn.removeAttribute('aria-current');
      });
      ['template','check','history'].forEach(name => { el(name).hidden = name !== page; });
      panel.querySelector('.eb-preview-caption').textContent = {math:'公式预览',refs:'文献预览',template:'结尾预览', check:'正文预览', history:'版本预览'}[page];
      panel.querySelector('.eb-scroll').scrollTop = panel.querySelector('.eb-controls').scrollTop = 0;
      el('confirm').hidden = page === 'check';
      el('fix-selected').hidden = el('clear-picks').hidden = true;
      el('confirm').disabled = true;
      panel.querySelector('.eb-nav .active').focus({preventScroll:true});
      hint('正在读取…');
      try {
        composer.open(page);
        if (direct) panel.querySelector(page==='math'?'#ec-formula':'#ec-list').focus({preventScroll:true});
        if (page === 'template') {
          if (current) draw();
          else await reload();
        }
        if (page === 'check') check();
        if (page === 'history') await history(stamp);
      } catch (err) { hint(err.message, true); }
    }
    panel.querySelectorAll('[data-page]').forEach(btn => { btn.onclick = () => open(btn.dataset.page); });
    el('back').onclick = el('dismiss').onclick = close;
    panel.onkeydown = event => {
      event.stopPropagation();
      if (event.key === 'Escape') close();
      if (event.key === 'Tab') {
        const items = Array.from(panel.querySelectorAll('button:enabled,input,select,textarea,summary,[tabindex="0"]')).filter(n => n.getClientRects().length);
        const end = event.shiftKey ? 0 : items.length - 1;
        if (document.activeElement === items[end]) {
          event.preventDefault();
          items[event.shiftKey ? items.length - 1 : 0].focus();
        }
      }
    };
    return { open, close, reset, visible: () => !panel.hidden };
  };
})();
