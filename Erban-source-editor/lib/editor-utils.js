(function (root, factory) {
  'use strict';

  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.ErbanEditorUtils = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var REMOVED_PREVIEW_TAGS = [
    'script', 'iframe', 'object', 'embed', 'form', 'input', 'select',
    'textarea', 'link', 'meta', 'base', 'applet', 'style'
  ];

  function isToggleShortcut(event) {
    if (!event || event.altKey || !event.shiftKey) return false;
    if (!event.ctrlKey && !event.metaKey) return false;
    var key = String(event.key || '').toLowerCase();
    var code = String(event.code || '').toLowerCase();
    return key === 'e' || code === 'keye';
  }

  function isSupportedImportFile(file) {
    var name = String((file && file.name) || '').toLowerCase();
    return /\.(html|htm|txt)$/.test(name);
  }

  var VOID_TAGS = {
    area: true,
    base: true,
    br: true,
    col: true,
    embed: true,
    hr: true,
    img: true,
    input: true,
    link: true,
    meta: true,
    param: true,
    source: true,
    track: true,
    wbr: true
  };

  function findTagEnd(html, start) {
    if (html.startsWith('<!--', start)) {
      var end = html.indexOf('-->', start + 4);
      return end === -1 ? -1 : end + 2;
    }
    var quote = '';
    for (var i = start + 1; i < html.length; i++) {
      var ch = html.charAt(i);
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        return i;
      }
    }
    return -1;
  }

  function tokenizeHTML(html, preserveBlocks) {
    var value = String(html || '');
    var tokens = [];
    var i = 0;

    while (i < value.length) {
      if (value.charAt(i) === '<' && /[a-z!?/]/i.test(value.charAt(i + 1))) {
        var end = findTagEnd(value, i);
        if (end === -1) {
          tokens.push({ type: 'text', value: value.slice(i), incomplete: true });
          break;
        }
        var tag = value.slice(i, end + 1);
        var block = preserveBlocks && tag.match(/^<(pre|code|script|style|textarea)(?=[\s>])/i);
        if (block) {
          var close = new RegExp('</' + block[1] + '\\s*>', 'ig');
          close.lastIndex = end + 1;
          if (close.exec(value)) {
            end = close.lastIndex - 1;
            tag = value.slice(i, end + 1);
          }
        }
        tokens.push({ type: 'tag', value: tag });
        i = end + 1;
      } else {
        var next = value.indexOf('<', i + 1);
        if (next === -1) next = value.length;
        tokens.push({ type: 'text', value: value.slice(i, next) });
        i = next;
      }
    }

    return tokens;
  }

  function tagInfo(tag) {
    var text = String(tag || '').trim();
    if (!text || /^<!--/.test(text) || /^<!/i.test(text) || /^<\?/.test(text)) {
      return { kind: 'special', name: '' };
    }

    var closing = text.match(/^<\/\s*([^\s>\/]+)/);
    if (closing) return { kind: 'close', name: closing[1].toLowerCase() };

    var opening = text.match(/^<\s*([^\s>\/]+)/);
    if (!opening) return { kind: 'special', name: '' };

    var name = opening[1].toLowerCase();
    if (/\/\s*>$/.test(text) || VOID_TAGS[name] || /<\/(?:pre|code|script|style|textarea)\s*>$/i.test(text)) {
      return { kind: 'self', name: name };
    }
    return { kind: 'open', name: name };
  }

  function isSourceIndent(tokens, i) {
    return tokens[i].type === 'text' && /^[ \t\r\n]*[\r\n][ \t\r\n]*$/.test(tokens[i].value) &&
      i > 0 && tokens[i - 1].type === 'tag' && i + 1 < tokens.length && tokens[i + 1].type === 'tag';
  }

  function formatSourceHTML(html) {
    var tokens = tokenizeHTML(html, true);
    var lines = [];
    var current = [];
    var previousKept = null;

    for (var i = 0; i < tokens.length; i++) {
      var token = tokens[i];
      if (isSourceIndent(tokens, i)) continue;

      if (token.type === 'tag' && previousKept && previousKept.type === 'tag' && current.length) {
        lines.push(current);
        current = [];
      }

      current.push(token);
      previousKept = token;
    }

    if (current.length) lines.push(current);

    var indent = 0;
    var result = [];
    for (var lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      var lineTokens = lines[lineIndex];
      var firstTagInfo = null;
      var netIndent = 0;
      var text = '';

      for (var j = 0; j < lineTokens.length; j++) {
        var lineToken = lineTokens[j];
        text += lineToken.value;
        if (lineToken.type !== 'tag') continue;

        var info = tagInfo(lineToken.value);
        if (!firstTagInfo) firstTagInfo = info;
        if (info.kind === 'open') netIndent++;
        if (info.kind === 'close') netIndent--;
      }

      if (!text) continue;

      var lineIndent = firstTagInfo && firstTagInfo.kind === 'close' ? Math.max(indent - 1, 0) : indent;
      result.push(new Array(lineIndent + 1).join('  ') + text);
      indent = Math.max(indent + netIndent, 0);
    }

    return result.join('\n');
  }

  function prepareLoadedHTML(html) {
    return formatSourceHTML(html);
  }

  function prepareArticleHTML(html) {
    var tokens = tokenizeHTML(html, true);
    return tokens.map(function (token, i) {
      return isSourceIndent(tokens, i) ? '' : token.value;
    }).join('');
  }

  // Work with source offsets so that changing the footer never serializes the article.
  function matchAttribute(tag, name) {
    var pattern = /([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
    var match;
    while ((match = pattern.exec(tag))) {
      if (match[1].toLowerCase() === name) return match;
    }
    return null;
  }

  function attribute(tag, name) {
    var match = matchAttribute(tag, name);
    return match ? match[2] || match[3] || match[4] || '' : '';
  }

  function findMissingImages(html) {
    var offset = 0;
    var missing = [];
    tokenizeHTML(html, true).forEach(function (token) {
      if (token.type === 'tag' && /^<img(?=[\s/>])/i.test(token.value) &&
          !attribute(token.value, 'src').trim() && !attribute(token.value, 'data-src').trim()) {
        missing.push({ start: offset, end: offset + token.value.length });
      }
      offset += token.value.length;
    });
    return missing;
  }

  function isBlankText(text) {
    return !text.replace(/&(?:nbsp|ensp|emsp|thinsp|ZeroWidthSpace|zwnj|zwj);|&#(x[\da-f]+|\d+);/gi, function (entity, code) {
      if (!code) return '';
      var n = /^x/i.test(code) ? parseInt(code.slice(1), 16) : Number(code);
      return n <= 65535 ? String.fromCharCode(n) : entity;
    }).replace(/[\s\u200b-\u200d\u2060]/g, '');
  }

  function classifyEndNode(node) {
    if (node.name === '#text') {
      node.blank = isBlankText(node.tag);
      return;
    }
    var style = attribute(node.tag, 'style');
    if (node.name === 'mp-style-type' || node.tag.startsWith('<!--') || /(?:^|;)\s*display\s*:\s*none\b/i.test(style)) {
      node.meta = true;
      return;
    }
    if (node.name === 'br') { node.blank = true; return; }
    // Do not descend into links, media, widgets, code, layout tracks or decorated spacers.
    var layout = /(?:^|;)\s*display\s*:\s*(?:inline-)?(?:flex|grid)/i.test(style);
    if (!/^(p|div|section|span|strong|b|i|em|u|s|font|small|sub|sup)$/.test(node.name) ||
        (layout && (node.children.length !== 1 || node.children[0].blank)) ||
        /(?:^|;)\s*(?:background(?:-image)?|border(?:-[\w-]+)?|height|white-space)\s*:(?!\s*(?:none|0(?:px)?|normal|auto)\s*(?:;|$))/i.test(style) ||
        /(?:^|;)\s*overflow(?:-x)?\s*:\s*(?:auto|scroll)/i.test(style) ||
        attribute(node.tag, 'id') || attribute(node.tag, 'data-src')) return;
    node.container = true;
    node.meta = node.children.length > 0 && node.children.every(function (child) { return child.meta; });
    node.blank = node.children.every(function (child) { return child.blank; });
  }

  function articleTree(html, fragment) {
    var root = { children: [], container: true };
    var stack = [root];
    var tokens = tokenizeHTML(html, true);
    var offset = 0;
    for (var i = 0; i < tokens.length; i++) {
      var token = tokens[i];
      if (token.incomplete) return null;
      var parent = stack[stack.length - 1];
      var start = offset;
      offset += token.value.length;
      if (token.type === 'text' && /^[ \r\n\t]*$/.test(token.value)) continue;
      var info = token.type === 'tag' ? tagInfo(token.value) : { name: '#text' };
      if (info.kind === 'close') {
        // A copied selection can include its ancestors' closing tags. This
        // tolerance belongs to template import only, never to the article.
        if (fragment && stack.length === 1 && /^(?:<\/section\s*>\s*)+$/i.test(html.slice(start))) break;
        if (stack.length === 1 || parent.name !== info.name) return null;
        parent.end = offset;
        classifyEndNode(stack.pop());
        continue;
      }
      var node = { name: info.name, tag: token.value, start: start, end: offset, children: [] };
      parent.children.push(node);
      if (info.kind === 'open') stack.push(node);
      else classifyEndNode(node);
    }
    return stack.length === 1 ? root : null;
  }

  // Follow only the last visible branch. Hidden WeChat metadata stays in place.
  function articleEnd(html, removeBlanks) {
    var node = articleTree(html);
    var path = [];
    var cuts = [];
    while (node && node.container) {
      var children = node.children;
      node = null;
      for (var i = children.length - 1; i >= 0; i--) {
        var child = children[i];
        if (child.meta) continue;
        if (!child.blank || !removeBlanks) {
          node = child;
          path.push(node);
          break;
        }
        var start = child.start;
        var next = children[i + 1];
        if (i > 0 && children[i - 1].name !== '#text' &&
            !(next && next.meta && child.end === next.start)) start = children[i - 1].end;
        cuts.push({ start: start, end: child.end });
      }
    }
    return { path: path, cuts: cuts };
  }

  function trimArticleEnd(html) {
    var end = articleEnd(html, true);
    if (!end.path.length) return { html: html, removed: 0 };
    // Cuts are in right-to-left order, including those in the final nested section.
    var parts = [];
    var cursor = html.length;
    end.cuts.forEach(function (cut) {
      parts.push(html.slice(cut.end, cursor));
      cursor = cut.start;
    });
    parts.push(html.slice(0, cursor));
    return { html: parts.reverse().join(''), removed: end.cuts.length };
  }

  // Some editors append an editable paragraph after a template on save. Supply
  // a non-empty, zero-height paragraph only when compatibility mode is requested.
  var END_GUARD = '<p style="margin:0;padding:0;height:0;min-height:0;line-height:0;font-size:0;overflow:hidden">&#8203;</p>';
  function hasEndGuard(html) {
    var last = articleEnd(html, false).path[0];
    return !!(last && last.name === 'p' && last.blank &&
      /(?:^|;)\s*line-height\s*:\s*0(?:px)?\s*(?:;|$)/i.test(attribute(last.tag, 'style')) &&
      /(?:\u200b|&#8203;|&#x200b;)/i.test(html.slice(last.start, last.end)));
  }
  function preventTrailingLine(html) {
    if (hasEndGuard(html)) return { html: html, removed: 0 };
    var result = cleanArticleEnd(html);
    var last = articleEnd(result.html, false).path[0];
    if (last && !last.blank) {
      result.html = result.html.slice(0, last.end) + END_GUARD + result.html.slice(last.end);
    }
    return result;
  }

  function bottomSpacing(style, name) {
    var value = '';
    style.split(';').forEach(function (declaration) {
      var pair = declaration.split(':');
      var prop = pair[0].trim().toLowerCase();
      if (!pair[1] || (prop !== name && prop !== name + '-bottom')) return;
      var sides = pair[1].trim().split(/\s+/);
      value = sides[2] || sides[0];
    });
    return parseFloat(value) > 0;
  }

  function imageParagraph(node) {
    if (node.name !== 'p' || !node.container) return false;
    while (node.children.length === 1 && /^(p|span|strong|b|font)$/.test(node.name)) node = node.children[0];
    return node.name === 'img' && !!(attribute(node.tag, 'data-src') || attribute(node.tag, 'src'));
  }

  function zeroStyle(style, prop) {
    var pattern = new RegExp('(^|;)(\\s*' + prop + '\\s*:\\s*)([^;!]+)', 'ig');
    if (pattern.test(style)) {
      var changed = style.replace(pattern, function (original, separator, key, value) {
        return /^0(?:\.0+)?(?:px|em|rem|%)?$/i.test(value.trim()) ? original : separator + key + '0';
      });
      if (prop === 'line-height' || !bottomSpacing(changed, prop.split('-')[0])) return changed;
    }
    return style + (style && !style.endsWith(';') ? ';' : '') + prop + ':0' + (style.endsWith(';') ? ';' : '');
  }

  function updateStyle(tag, style) {
    var match = matchAttribute(tag, 'style');
    if (!match) return tag.replace(/(\s*\/?>)$/, function (end) { return ' style="' + style + '"' + end; });
    if (match[4] !== undefined) return tag;
    var end = match.index + match[0].length - 1;
    return tag.slice(0, end - (match[2] || match[3] || '').length) + style + tag.slice(end);
  }

  function tightenArticleEnd(html, templateOnly) {
    var path = articleEnd(html, false).path;
    var outer = path[0];
    var isTemplate = path.some(function (node) {
      return node.name === 'section' && (attribute(node.tag, 'data-mpa-powered-by') || attribute(node.tag, 'powered-by'));
    });
    if (templateOnly && !(isTemplate && path.some(imageParagraph))) return { html: html, changed: 0 };
    var changed = 0;
    path.reverse().forEach(function (node) {
      if (!node.container || !/^(p|section|div)$/.test(node.name) || node.blank) return;
      var style = attribute(node.tag, 'style');
      var updated = style;
      if ((!templateOnly || node === outer) && bottomSpacing(style, 'margin')) {
        updated = zeroStyle(updated, 'margin-bottom');
      }
      if (!templateOnly && bottomSpacing(style, 'padding')) updated = zeroStyle(updated, 'padding-bottom');
      if (imageParagraph(node)) updated = zeroStyle(updated, 'line-height');
      if (updated === style) return;
      var tag = updateStyle(node.tag, updated);
      if (tag === node.tag) return;
      html = html.slice(0, node.start) + tag + html.slice(node.start + node.tag.length);
      changed++;
    });
    return { html: html, changed: changed };
  }

  function cleanArticleEnd(html) {
    var trimmed = trimArticleEnd(html);
    var result = tightenArticleEnd(trimmed.html, true);
    result.removed = trimmed.removed;
    return result;
  }

  function escapeHTML(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function spanToken(className, value) {
    return '<span class="' + className + '">' + escapeHTML(value) + '</span>';
  }

  function readName(value, start) {
    var i = start;
    while (i < value.length && !/[\s=/>]/.test(value.charAt(i))) i++;
    return i;
  }

  function readQuoted(value, start) {
    var quote = value.charAt(start);
    var i = start + 1;
    while (i < value.length) {
      if (value.charAt(i) === quote) return i + 1;
      i++;
    }
    return value.length;
  }

  function nextNonSpaceIndex(value, start) {
    var i = start;
    while (i < value.length && /\s/.test(value.charAt(i))) i++;
    return i;
  }

  function highlightTagSource(tag) {
    if (/^<!--/.test(tag)) return spanToken('wx-src-token-comment', tag);
    if (/^<!/i.test(tag) || /^<\?/.test(tag)) return spanToken('wx-src-token-tag', tag);

    var result = '';
    var i = 0;
    var expectingTagName = false;

    while (i < tag.length) {
      var ch = tag.charAt(i);

      if (ch === '<') {
        if (tag.charAt(i + 1) === '/') {
          result += spanToken('wx-src-token-tag', '</');
          i += 2;
        } else {
          result += spanToken('wx-src-token-tag', '<');
          i++;
        }
        expectingTagName = true;
        continue;
      }

      if (expectingTagName) {
        if (/\s/.test(ch)) {
          result += escapeHTML(ch);
          i++;
          continue;
        }
        var tagNameEnd = readName(tag, i);
        result += spanToken('wx-src-token-tag', tag.slice(i, tagNameEnd));
        i = tagNameEnd;
        expectingTagName = false;
        continue;
      }

      if (ch === '"' || ch === "'") {
        var quotedEnd = readQuoted(tag, i);
        result += spanToken('wx-src-token-string', tag.slice(i, quotedEnd));
        i = quotedEnd;
        continue;
      }

      if (ch === '/' || ch === '>') {
        result += spanToken('wx-src-token-tag', ch);
        i++;
        continue;
      }

      if (/\s/.test(ch) || ch === '=') {
        result += escapeHTML(ch);
        i++;
        continue;
      }

      var nameEnd = readName(tag, i);
      var nextIndex = nextNonSpaceIndex(tag, nameEnd);
      var className = tag.charAt(nextIndex) === '=' ? 'wx-src-token-attr' : 'wx-src-token-text';
      result += spanToken(className, tag.slice(i, nameEnd));
      i = nameEnd;
    }

    return result;
  }

  function highlightHTMLSource(html) {
    var source = String(html || '');
    var tokens = tokenizeHTML(source);
    var result = '';
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i].type === 'tag') {
        result += highlightTagSource(tokens[i].value);
      } else {
        result += escapeHTML(tokens[i].value);
      }
    }
    if (/(?:\r\n|\r|\n)$/.test(source)) {
      result += '<span class="wx-src-token-tail">&#8203;</span>';
    }
    return result || '<br>';
  }

  function findTextMatches(text, query, options) {
    var value = String(text || '');
    var needle = String(query || '');
    if (!needle) return [];

    var caseSensitive = !!(options && options.caseSensitive);
    var haystack = caseSensitive ? value : value.toLowerCase();
    var target = caseSensitive ? needle : needle.toLowerCase();
    var matches = [];
    var index = haystack.indexOf(target);

    while (index !== -1) {
      matches.push({ start: index, end: index + needle.length });
      index = haystack.indexOf(target, index + needle.length);
    }

    return matches;
  }

  function getLineIndexAtOffset(text, offset) {
    var value = String(text || '');
    var safeOffset = Math.max(0, Math.min(Number(offset) || 0, value.length));
    var line = 0;
    for (var i = 0; i < safeOffset; i++) {
      if (value.charAt(i) === '\n') line++;
    }
    return line;
  }

  function getScrollTopForTextOffset(text, offset, options) {
    var lineHeight = Number(options && options.lineHeight) || 20;
    var viewportHeight = Number(options && options.viewportHeight) || 0;
    var lineIndex = getLineIndexAtOffset(text, offset);
    return Math.max(0, Math.round(lineIndex * lineHeight - viewportHeight / 2 + lineHeight / 2));
  }

  function getInlineStyleValue(styleText, propName) {
    var parts = String(styleText || '').split(';');
    var target = String(propName || '').toLowerCase();
    for (var i = 0; i < parts.length; i++) {
      var piece = parts[i];
      var colon = piece.indexOf(':');
      if (colon === -1) continue;
      var name = piece.slice(0, colon).trim().toLowerCase();
      if (name === target) return piece.slice(colon + 1).trim();
    }
    return '';
  }

  function mergeParagraphStyle(existingStyle, baseStyle) {
    var base = String(baseStyle || '').replace(/;?\s*$/, '');
    var textAlign = getInlineStyleValue(existingStyle, 'text-align');
    if (textAlign && !getInlineStyleValue(base, 'text-align')) {
      base += ';text-align:' + textAlign;
    }
    return base;
  }

  function isJavascriptUrl(value) {
    return /^\s*javascript:/i.test(String(value || ''));
  }

  function preparePreviewWithDOM(html) {
    var parser = new DOMParser();
    var doc = parser.parseFromString('<!doctype html><html><body><div id="erban-preview-root">' + html + '</div></body></html>', 'text/html');
    var previewRoot = doc.getElementById('erban-preview-root');
    if (!previewRoot) return html;

    var walker = doc.createTreeWalker(previewRoot, NodeFilter.SHOW_ELEMENT, null, false);
    var removeList = [];

    while (walker.nextNode()) {
      var el = walker.currentNode;
      var tag = el.tagName.toLowerCase();
      if (REMOVED_PREVIEW_TAGS.indexOf(tag) !== -1) {
        removeList.push(el);
        continue;
      }

      Array.prototype.slice.call(el.attributes).forEach(function (attr) {
        var name = attr.name.toLowerCase();
        if (/^on/i.test(name) || isJavascriptUrl(attr.value)) {
          el.removeAttribute(attr.name);
        }
      });

      if (tag === 'img' && !el.getAttribute('src') && el.getAttribute('data-src')) {
        el.setAttribute('src', el.getAttribute('data-src'));
      }
    }

    removeList.forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });

    return previewRoot.innerHTML;
  }

  function preparePreviewWithStrings(html) {
    var result = String(html || '');
    REMOVED_PREVIEW_TAGS.forEach(function (tag) {
      var paired = new RegExp('<' + tag + '\\b[^>]*>[\\s\\S]*?<\\/' + tag + '>', 'gi');
      var single = new RegExp('<' + tag + '\\b[^>]*\\/?>', 'gi');
      result = result.replace(paired, '').replace(single, '');
    });
    result = result.replace(/\s+on[a-z]+\s*=\s*(["']).*?\1/gi, '');
    result = result.replace(/\s+[a-z0-9:-]+\s*=\s*(["'])\s*javascript:[\s\S]*?\1/gi, '');
    result = result.replace(/<img\b([^>]*?)>/gi, function (match, attrs) {
      if (/\ssrc\s*=/i.test(attrs) || !/\sdata-src\s*=/i.test(attrs)) return match;
      var dataSrcMatch = attrs.match(/\sdata-src\s*=\s*(["'])(.*?)\1/i);
      if (!dataSrcMatch) return match;
      return '<img' + attrs + ' src="' + dataSrcMatch[2] + '">';
    });
    return result;
  }

  function preparePreviewHTML(html) {
    if (!html) return '';
    var source = prepareArticleHTML(html);
    if (typeof DOMParser !== 'undefined' && typeof NodeFilter !== 'undefined') {
      return preparePreviewWithDOM(source);
    }
    return preparePreviewWithStrings(source);
  }

  return {
    articleTree: articleTree,
    rawArticleText: function(html) {
      return tokenizeHTML(html, true).filter(token => token.type === 'text').map(token => token.value).join('');
    },
    attribute: attribute,
    updateStyle: updateStyle,
    escapeHTML: escapeHTML,
    cleanArticleEnd: cleanArticleEnd,
    trimArticleEnd: trimArticleEnd,
    preventTrailingLine: preventTrailingLine,
    hasEndGuard: hasEndGuard,
    tightenArticleEnd: tightenArticleEnd,
    findMissingImages: findMissingImages,
    prepareArticleHTML: prepareArticleHTML,
    findTextMatches: findTextMatches,
    formatSourceHTML: formatSourceHTML,
    getScrollTopForTextOffset: getScrollTopForTextOffset,
    highlightHTMLSource: highlightHTMLSource,
    isToggleShortcut: isToggleShortcut,
    isSupportedImportFile: isSupportedImportFile,
    mergeParagraphStyle: mergeParagraphStyle,
    prepareLoadedHTML: prepareLoadedHTML,
    preparePreviewHTML: preparePreviewHTML
  };
});
