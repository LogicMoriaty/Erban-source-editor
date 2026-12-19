(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./editor-utils.js'));
  else root.ErbanPublishing = factory(root.ErbanEditorUtils);
})(globalThis, function (u) {
  'use strict';

  function walk(tree, visit) {
    const pending = [tree];
    while (pending.length) {
      const node = pending.pop();
      if (node !== tree) visit(node);
      for (let i = node.children.length - 1; i >= 0; i--) pending.push(node.children[i]);
    }
  }

  function visibleText(node) {
    let text = '';
    walk(node, item => { if (item.name === '#text') text += item.tag; });
    return text.replace(/&nbsp;|[\s\u200b-\u200d]/gi, '');
  }

  const byline = /^(编辑|责任编辑|责编|署名)\s*[:：]/;
  const sourceLine = /^来源\s*[:：]/;
  const heading = /(?:热门文章|热门推文|热文|近期热门|精选文章)?top\s*10/i;
  const disclaimer = /转载内容仅代表|如需转载请联系|不代表.{1,32}立场/;
  const invalid = '未识别到完整的编辑署名和 Top10 推荐区，请选择模板全文';

  // The signature and the recommendations are sibling branches even when
  // native templates are wrapped in additional sections. Keep raw offsets.
  function footerRegion(html, tree) {
    let signature, title;
    const parents = new Map();
    walk(tree, node => {
      for (const child of node.children) parents.set(child, node);
      if (node.name === 'p' && byline.test(visibleText(node))) signature = node;
      if (signature && node.name === '#text' && heading.test(node.tag) && !title) title = node;
    });
    if (!signature || !title || title.start < signature.end) return null;
    const parentOf = node => parents.get(node) || tree;
    let credit = signature;
    while (parentOf(credit) !== tree && parentOf(credit).end < title.end) credit = parentOf(credit);
    const parent = parentOf(credit);
    let header = title;
    while (parentOf(header) !== parent && parentOf(header) !== tree) header = parentOf(header);
    const siblings = parent.children;
    const index = siblings.indexOf(credit);
    if (index < 0 || siblings.indexOf(header) !== index + 1) return null;
    const reprint = credit !== signature && disclaimer.test(visibleText(credit));
    if (credit !== signature && !reprint) return null;
    const prev = siblings[index - 1];
    const start = prev && prev.name === 'p' && /^这里复制正文[。！]?$/.test(visibleText(prev)) ? prev.start : credit.start;
    let last = siblings.length - 1;
    while (last > index && (siblings[last].blank || siblings[last].meta)) last--;
    const end = siblings[last].end;
    const recommendations = html.slice(header.start, end);
    if (!/<a\s/i.test(recommendations)) return null;
    const tail = siblings.slice(index + 2, last + 1);
    const complete = tail.every((n,i) => {
      if (n.blank) return true;
      const raw = html.slice(n.start, n.end);
      if (/<img\s/i.test(raw)) return i === tail.length - 1;
      return /<a\s/i.test(raw) && (i === 0 || /^\d{1,2}[.、．]/.test(visibleText(n)));
    });
    let atEnd = complete;
    if (reprint && credit.children.some(n => {
      if (n === signature || n.name === 'hr' || n.blank || n.meta) return false;
      const text = visibleText(n);
      return !sourceLine.test(text) && !disclaimer.test(text) && !(!text && /<img\s/i.test(html.slice(n.start,n.end)));
    })) atEnd = false;
    for (let branch = parent; branch !== tree; branch = parentOf(branch)) {
      const list = parentOf(branch).children;
      if (list.slice(list.indexOf(branch) + 1).some(n => !n.meta && !n.blank)) atEnd = false;
    }
    const visibleEnd = siblings.slice(last + 1).find(n => n.meta);
    const replaceEnd = visibleEnd ? visibleEnd.start : siblings[siblings.length - 1].end;
    return { signature, credit, recommendations, reprint, start, end, replaceEnd, atEnd };
  }

  function checkFragment(fragment) {
    if (/<(?:script|style|iframe|form|embed|object|input|base|link|meta|template)\b|\son\w+\s*=|javascript\s*:/i.test(fragment)) {
      throw new Error('模板含有活动内容，请仅导入公众号排版 HTML');
    }
    if (typeof document === 'undefined') return;
    const inert = document.createElement('template');
    inert.innerHTML = fragment;
    for (const el of inert.content.querySelectorAll('*')) {
      if (Array.from(el.attributes).some(attr => /^on/i.test(attr.name) || /^javascript:/i.test(attr.value.replace(/\s/g,'')))) {
        throw new Error('模板中含有不安全的属性');
      }
    }
  }

  function parseTemplate(raw) {
    const html = u.prepareArticleHTML(String(raw).trim());
    const tree = u.articleTree(html, true);
    const region = tree && footerRegion(html, tree);
    if (!region || !region.atEnd) throw new Error(invalid);
    const { credit, signature, reprint, recommendations, end } = region;
    const fragment = html.slice(credit.start, end);
    checkFragment(fragment);
    const source = credit.children.find(n => n.name === 'p' && sourceLine.test(visibleText(n)));
    const first = credit.children.find(n => n.name === 'p') || signature;
    return {
      html: fragment, reprint, recommendations,
      editor: html.slice(signature.start, signature.end),
      source: source ? html.slice(source.start, source.end) : '',
      prefix: reprint ? html.slice(credit.start, first.start) : '',
      suffix: reprint ? html.slice(signature.end, credit.end) : ''
    };
  }

  function parseLibraryItem(raw) {
    if (/top\s*10|这里复制正文|YourName|转载内容仅代表/i.test(raw)) return parseTemplate(raw);
    const html = u.prepareArticleHTML(raw.trim());
    const tree = u.articleTree(html);
    if (!tree || !/<(?:p|section|img|hr|blockquote|ul|ol)(?:\s|>)/i.test(html) ||
        /<mp-style-type\b|<button\b|contenteditable\s*=/i.test(html)) throw new Error('请选择有效的模板正文');
    checkFragment(html);
    return { general:true, html };
  }

  function fillLine(html, label, value) {
    const tree = u.articleTree(html);
    const texts = [];
    walk(tree, node => { if (node.name === '#text') texts.push(node); });
    let result = html;
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      result = result.slice(0, t.start) + (i ? '' : label + u.escapeHTML(value)) + result.slice(t.end);
    }
    return result;
  }

  function renderFooter(model, options) {
    const editor = String(options.editor || '').trim();
    if (!editor) throw new Error('请填写编辑署名');
    const label = visibleText(u.articleTree(model.editor)).match(byline)[1] + '：';
    const signature = fillLine(model.editor, label, editor);
    if (options.mode === 'original') return signature + model.recommendations;
    if (!model.reprint || options.mode !== 'reprint') throw new Error('该模板缺少转载声明，请选择转载模板');
    const source = String(options.source || '').trim();
    const qr = String(options.qr || '').trim();
    let result = model.prefix;
    if (source) {
      const line = model.source || '<p><strong style="font-size:14px;color:#888">来源：</strong></p>';
      result += fillLine(line, '来源：', source).replace(/<span\b[^>]*><br\s*\/?><\/span>(?=<\/p>$)/i, '');
    }
    if (qr) {
      if (!/^https:\/\/[^\s"'<>]+$/i.test(qr) && !/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(qr)) {
        throw new Error('请填写 HTTPS 二维码图片地址，或选择 PNG、JPG、WebP 图片');
      }
      const url = u.escapeHTML(qr);
      result += '<p style="text-align:center;margin:8px 0;line-height:0"><img class="rich_pages wxw-img" alt="来源二维码" style="width:160px;max-width:100%;height:auto" data-src="' + url + '" src="' + url + '"></p>';
    }
    return result + signature + model.suffix + model.recommendations;
  }

  function insertFooter(html, footer, replace) {
    const tree = u.articleTree(html);
    if (!tree) throw new Error('正文标签未配对，请先检查源码');
    const region = footerRegion(html, tree);
    if (region) {
      if (!region.atEnd) throw new Error('Top10 后面还有正文，已停止替换，请先核对文末');
      if (!replace) throw new Error('已发现 Top10 结尾，请确认替换');
      return html.slice(0, region.start) + footer + html.slice(region.replaceEnd);
    }
    if (replace) throw new Error('未找到可安全替换的结尾模板');
    return appendSnippet(html, footer);
  }

  function appendSnippet(html, footer) {
    const tree = u.articleTree(html);
    if (!tree) throw new Error('正文标签未配对，请先检查源码');
    const last = tree.children.filter(n => !n.meta).pop();
    const index = last ? last.end : 0;
    return html.slice(0, index) + footer + html.slice(index);
  }

  function inspectArticle(html) {
    const tree = u.articleTree(html);
    const issues = [];
    if (!tree) return [{type:'markup', label:'标签未配对，请检查源码', start:0, end:Math.min(50, html.length)}];
    function warn(node, type, label) {
      issues.push({ type, label, start:node.start, end:node.name === '#text' ? node.end : node.start + node.tag.length });
    }
    walk(tree, node => {
      const attr = name => u.attribute(node.tag, name).trim();
      if (node.name === '#text') {
        if (/这里复制正文|YourName|来源\s*[:：]\s*Source|下方加上二维码/i.test(node.tag)) warn(node, 'placeholder', '模板占位文字未替换');
        return;
      }
      if (node.name === 'img') {
        const src = attr('data-src') || attr('src');
        if (!src) warn(node, 'image', '图片缺少地址');
        else if (!/^(?:https?:)?\/\//i.test(src)) warn(node, 'image', '本地或临时图片，请核对微信素材地址');
      }
      if (node.name === 'a' && !attr('data-miniprogram-appid') && !/^(https?:\/\/|\/\/|#.+|weixin:\/\/)/i.test(attr('href'))) {
        warn(node, 'link', '链接为空或地址格式异常');
      }
      const font = attr('style').match(/(?:^|;)\s*font-size\s*:\s*([\d.]+)px/i);
      if (font && +font[1] && (+font[1] < 12 || +font[1] > 32)) warn(node, 'font', '请核对字号 ' + font[1] + 'px');
      const gap = attr('style').match(/(?:^|;)\s*(?:margin|padding)-(?:top|bottom)\s*:\s*([\d.]+)px/i);
      if (gap && +gap[1] > 48) warn(node, 'spacing', '较大的段落间距 ' + gap[1] + 'px');
    });
    const cleaned = u.cleanArticleEnd(html);
    if ((cleaned.removed || cleaned.changed) && !u.hasEndGuard(html)) {
      const tail = tree.children.filter(n => !n.meta).pop();
      if (tail) warn(tail, 'spacing', '文末存在可清理的空行或模板间距');
    }
    return issues;
  }

  function bodyEnd(html) {
    const tree = u.articleTree(html);
    if (!tree) return null;
    const footer = footerRegion(html,tree);
    return footer?.atEnd ? footer.start : html.length;
  }

  function mappedPreview(html) {
    const tree = u.articleTree(html);
    if (!tree) return u.preparePreviewHTML(html);
    const parts = [];
    let offset = 0;
    walk(tree, node => {
      if (!/^(p|section|div|figure|figcaption|span|img|a|strong|b|i|em|font|small|u|s|mark|li|h[1-6]|pre|blockquote|hr|table|video|svg)$/.test(node.name)) return;
      const pos = node.start + node.name.length + 1;
      parts.push(html.slice(offset,pos), ' data-eb-source="' + node.start + '" data-eb-end="' + node.end + '"');
      offset = pos;
    });
    parts.push(html.slice(offset));
    return u.preparePreviewHTML(parts.join(''));
  }

  function draftKey(search) {
    const params = new URLSearchParams(search);
    const id = params.get('appmsgid') || params.get('appmsg_id');
    const index = params.get('itemidx') || params.get('item_idx') || params.get('idx') || '0';
    return /^[1-9]\d*$/.test(id) && /^\d+$/.test(index) ? 'erban.history.' + id + '.' + index : '';
  }

  function addSnapshot(list, html, label) {
    if (list.length && list[0].html === html) return list;
    return [{ html, label, time: Date.now() }].concat(list).slice(0, 10);
  }

  return { parseTemplate, parseLibraryItem, renderFooter, insertFooter, appendSnippet, inspectArticle, bodyEnd, mappedPreview, draftKey, addSnapshot };
});
