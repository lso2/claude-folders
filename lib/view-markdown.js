// lib/view-markdown.js
// Turns markdown into safe HTML for the offline chat view: blocks, lists, tables, links and emphasis.
// Loaded by the organizer, the offline library and the chat page files (copied beside them by lib/data-file.js).
// Globals: CF_MD_FENCE, CF_MD_BULLET, CF_MD_HR, CF_MD_ENTITIES, cfMdEscape, cfMdFenceOpen, cfMdFenceClose,
//          cfMdRender, cfMdBlocks, cfMdListItem, cfMdTableRow, cfMdTable, cfMdInline, cfMdLinkTail, cfMdLinkHtml,
//          cfMdEmphasis, cfMdNodesHtml, cfMdAutolinks, cfMdText
// Depends on: nothing at load. Callers pass hooks for code blocks and the export's own files.
// Notes: docs/notes/lib/view-markdown.js.md

const CF_MD_FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/;
const CF_MD_BULLET = /^( {0,3})([-+*]|\d{1,9}[.)])([ \t]+|$)(.*)$/;
const CF_MD_HR = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const CF_MD_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '\u00a9', reg: '\u00ae', hellip: '\u2026' };

function cfMdEscape(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// { indent, char, len, lang } for a fence line, else null. A backtick fence's info string has no backtick.
function cfMdFenceOpen(line) {
  const m = CF_MD_FENCE.exec(line);
  if (!m || (m[2][0] === '`' && m[3].includes('`'))) return null;
  return { indent: m[1].length, char: m[2][0], len: m[2].length, lang: m[3].trim().split(/\s+/)[0] || '' };
}

function cfMdFenceClose(line, fence) {
  const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  return !!m && m[1][0] === fence.char && m[1].length >= fence.len;
}

// hooks: { code(lang, text) -> html, ref(dest) -> ref or null, image(ref, alt) -> html, file(ref, labelHtml) -> html }
function cfMdRender(text, hooks) {
  return cfMdBlocks(String(text || '').replace(/\r\n?/g, '\n').split('\n'), hooks || {}, 0, false);
}

// tight: a tight list item's paragraphs carry no <p>. depth stops runaway nesting.
function cfMdBlocks(lines, hooks, depth, tight) {
  let out = '';
  let i = 0;
  const n = lines.length;
  const blank = s => !s.trim();
  const startsBlock = (s) => {
    if (cfMdFenceOpen(s) || CF_MD_HR.test(s) || /^ {0,3}#{1,6}(?:[ \t]|$)/.test(s) || /^ {0,3}>/.test(s)) return true;
    const b = CF_MD_BULLET.exec(s);
    return !!b && b[4].trim() !== '' && (!/\d/.test(b[2][0]) || /^1[.)]$/.test(b[2]));
  };
  while (i < n) {
    const line = lines[i];
    if (blank(line)) { i++; continue; }
    const fence = cfMdFenceOpen(line);
    if (fence) {
      const body = [];
      let j = i + 1;
      while (j < n && !cfMdFenceClose(lines[j], fence)) {
        body.push(fence.indent ? lines[j].replace(new RegExp('^ {0,' + fence.indent + '}'), '') : lines[j]);
        j++;
      }
      out += hooks.code ? hooks.code(fence.lang, body.join('\n')) : `<pre><code>${cfMdEscape(body.join('\n'))}</code></pre>`;
      i = j + 1;
      continue;
    }
    const heading = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const text = (heading[2] || '').replace(/(?:^|[ \t]+)#+$/, '');
      out += `<h${level}>${cfMdInline(text, hooks)}</h${level}>`;
      i++;
      continue;
    }
    if (CF_MD_HR.test(line)) { out += '<hr>'; i++; continue; }
    if (/^ {0,3}>/.test(line)) {
      const inner = [];
      while (i < n && !blank(lines[i]) && (/^ {0,3}>/.test(lines[i]) || (inner.length && !startsBlock(lines[i])))) {
        inner.push(lines[i].replace(/^ {0,3}> ?/, ''));
        i++;
      }
      out += `<blockquote>${depth < 24 ? cfMdBlocks(inner, hooks, depth + 1, false) : cfMdEscape(inner.join('\n'))}</blockquote>`;
      continue;
    }
    const bullet = CF_MD_BULLET.exec(line);
    if (bullet) {
      const ordered = /\d/.test(bullet[2][0]);
      const kind = ordered ? bullet[2].slice(-1) : bullet[2];
      const items = [];
      let loose = false;
      while (i < n) {
        const m = CF_MD_BULLET.exec(lines[i]);
        if (!m || CF_MD_HR.test(lines[i]) || (ordered ? m[2].slice(-1) !== kind || !/\d/.test(m[2][0]) : m[2] !== kind)) break;
        const item = cfMdListItem(lines, i, m, startsBlock);
        items.push({ lines: item.lines, start: ordered ? parseInt(m[2], 10) : null });
        if (item.loose) loose = true;
        i = item.end;
        let k = i;
        while (k < n && blank(lines[k])) k++;
        const next = k < n && !CF_MD_HR.test(lines[k]) ? CF_MD_BULLET.exec(lines[k]) : null;
        if (!next || (ordered ? next[2].slice(-1) !== kind || !/\d/.test(next[2][0]) : next[2] !== kind)) break;
        if (k > i) loose = true;
        i = k;
      }
      const tag = ordered ? 'ol' : 'ul';
      const start = ordered && items[0].start !== 1 ? ` start="${items[0].start}"` : '';
      out += `<${tag}${start}>` + items.map(it => {
        let body = it.lines;
        let box = '';
        const task = /^\[([ xX])\][ \t]+/.exec(body[0] || '');
        if (!ordered && task) {
          box = `<span class="cf-md-task${task[1] === ' ' ? '' : ' cf-md-done'}" aria-hidden="true"></span>`;
          body = [body[0].slice(task[0].length), ...body.slice(1)];
        }
        return `<li>${box}${depth < 24 ? cfMdBlocks(body, hooks, depth + 1, !loose) : cfMdEscape(body.join('\n'))}</li>`;
      }).join('') + `</${tag}>`;
      continue;
    }
    if (line.includes('|') && i + 1 < n) {
      const table = cfMdTable(lines, i, hooks);
      if (table) { out += table.html; i = table.end; continue; }
    }
    const para = [line];
    i++;
    let setext = 0;
    while (i < n && !blank(lines[i])) {
      if (/^ {0,3}=+[ \t]*$/.test(lines[i])) { setext = 1; i++; break; }
      if (/^ {0,3}-+[ \t]*$/.test(lines[i])) { setext = 2; i++; break; }
      if (startsBlock(lines[i])) break;
      if (lines[i].includes('|') && i + 1 < n && cfMdTableRow(lines[i + 1], true)) break;
      para.push(lines[i]);
      i++;
    }
    const inline = cfMdInline(para.map(s => s.replace(/^[ \t]+/, '')).join('\n'), hooks);
    if (setext) out += `<h${setext}>${inline}</h${setext}>`;
    else out += tight ? inline : `<p>${inline}</p>`;
  }
  return out;
}

// A list item from its marker line: its lines with the content indent removed, the index after its last line, and
// whether a blank line separates 2 of its blocks (a loose list)
function cfMdListItem(lines, i, m, startsBlock) {
  const n = lines.length;
  const expand = s => s.replace(/\t/g, '    ');
  const spaces = expand(m[3]).length;
  const width = m[1].length + m[2].length + (m[4] === '' || spaces > 4 ? 1 : spaces);
  const out = [spaces > 4 ? expand(m[3]).slice(1) + m[4] : m[4]];
  let end = i + 1;
  let loose = false;
  let sawBlank = false;
  let fence = cfMdFenceOpen(out[0]);
  for (let j = i + 1; j < n; j++) {
    const line = lines[j];
    if (!line.trim()) { sawBlank = true; continue; }
    const ex = expand(line);
    if (ex.match(/^ */)[0].length >= width) {
      while (out.length < j - i) out.push('');
      const inner = ex.slice(width);
      if (sawBlank && !fence) loose = true;
      out.push(inner);
      if (fence) { if (cfMdFenceClose(inner, fence)) fence = null; } else fence = cfMdFenceOpen(inner);
      end = j + 1;
      sawBlank = false;
      continue;
    }
    // A paragraph's lazy continuation line belongs to the item
    if (!fence && !sawBlank && !startsBlock(line) && !CF_MD_BULLET.test(line)) {
      out.push(line);
      end = j + 1;
      continue;
    }
    break;
  }
  return { lines: out, end, loose };
}

// The cells of a table row, or null. delim asks for the delimiter row and returns its alignments.
function cfMdTableRow(line, delim) {
  let s = line.trim();
  if (!s.includes('|')) return null;
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  for (let k = 0; k < s.length; k++) {
    if (s[k] === '\\' && s[k + 1] === '|') { cur += '|'; k++; continue; }
    if (s[k] === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += s[k];
  }
  cells.push(cur.trim());
  if (!delim) return cells;
  if (!cells.every(c => /^:?-+:?$/.test(c))) return null;
  return cells.map(c => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : ''));
}

// A GFM table starting at lines[i]: { html, end } or null
function cfMdTable(lines, i, hooks) {
  const head = cfMdTableRow(lines[i], false);
  const align = cfMdTableRow(lines[i + 1], true);
  if (!head || !align || head.length !== align.length) return null;
  const cell = (tag, text, k) => `<${tag}${align[k] ? ` style="text-align:${align[k]}"` : ''}>${cfMdInline(text || '', hooks)}</${tag}>`;
  let html = '<div class="cf-md-table"><table><thead><tr>' + head.map((c, k) => cell('th', c, k)).join('') + '</tr></thead><tbody>';
  let j = i + 2;
  while (j < lines.length && lines[j].trim() && lines[j].includes('|')) {
    const row = cfMdTableRow(lines[j], false);
    html += '<tr>' + align.map((a, k) => cell('td', row[k], k)).join('') + '</tr>';
    j++;
  }
  return { html: html + '</tbody></table></div>', end: j };
}

// Inline markdown as HTML: code spans, escapes, autolinks, links, images, emphasis, strikethrough and line breaks
function cfMdInline(text, hooks) {
  const src = String(text);
  const nodes = [];
  let buf = '';
  const flush = () => { if (buf) { nodes.push({ t: 'text', v: buf }); buf = ''; } };
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\\' && i + 1 < n) {
      if (src[i + 1] === '\n') { flush(); nodes.push({ t: 'html', v: '<br>' }); i += 2; continue; }
      if (/[!-/:-@[-`{-~]/.test(src[i + 1])) { buf += src[i + 1]; i += 2; continue; }
    }
    if (c === '`') {
      let run = 1;
      while (src[i + run] === '`') run++;
      const close = new RegExp('(?<!`)`{' + run + '}(?!`)', 'g');
      close.lastIndex = i + run;
      const m = close.exec(src);
      if (m) {
        let code = src.slice(i + run, m.index).replace(/\n/g, ' ');
        if (/^ .*[^ ].* $/.test(code)) code = code.slice(1, -1);
        flush();
        nodes.push({ t: 'html', v: `<code>${cfMdEscape(code)}</code>` });
        i = m.index + run;
        continue;
      }
      buf += src.slice(i, i + run);
      i += run;
      continue;
    }
    if (c === '<') {
      const auto = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.exec(src.slice(i, i + 2048));
      if (auto) { flush(); nodes.push({ t: 'html', v: cfMdLinkHtml(auto[1], cfMdEscape(auto[1]), hooks) }); i += auto[0].length; continue; }
    }
    // Every line break shows, as claude.ai shows them
    if (c === '\n') {
      buf = buf.replace(/[ \t]+$/, '');
      flush();
      nodes.push({ t: 'html', v: '<br>' });
      i++;
      while (src[i] === ' ') i++;
      continue;
    }
    if (c === '*' || c === '_' || c === '~') {
      let run = 1;
      while (src[i + run] === c) run++;
      const before = i > 0 ? src[i - 1] : ' ';
      const after = i + run < n ? src[i + run] : ' ';
      const ws = s => /\s/.test(s);
      const punct = s => /[!-/:-@[-`{-~\p{P}\p{S}]/u.test(s);
      const left = !ws(after) && (!punct(after) || ws(before) || punct(before));
      const right = !ws(before) && (!punct(before) || ws(after) || punct(after));
      flush();
      if (c === '~' && run !== 2) { buf += src.slice(i, i + run); i += run; continue; }
      nodes.push({
        t: 'delim', ch: c, n: run, orig: run,
        open: c === '_' ? left && (!right || punct(before)) : left,
        close: c === '_' ? right && (!left || punct(after)) : right
      });
      i += run;
      continue;
    }
    if (c === '!' && src[i + 1] === '[') { flush(); nodes.push({ t: 'open', image: true, active: true }); i += 2; continue; }
    if (c === '[') { flush(); nodes.push({ t: 'open', image: false, active: true }); i++; continue; }
    if (c === ']') {
      flush();
      let o = nodes.length - 1;
      while (o >= 0 && nodes[o].t !== 'open') o--;
      if (o < 0 || !nodes[o].active) {
        if (o >= 0) nodes.splice(o, 1, { t: 'text', v: nodes[o].image ? '![' : '[' });
        buf += ']';
        i++;
        continue;
      }
      const tail = cfMdLinkTail(src, i + 1);
      if (!tail) {
        nodes.splice(o, 1, { t: 'text', v: nodes[o].image ? '![' : '[' });
        buf += ']';
        i++;
        continue;
      }
      const opener = nodes[o];
      const inner = nodes.splice(o + 1);
      nodes.pop();
      cfMdEmphasis(inner, 0);
      const label = cfMdNodesHtml(inner, true);
      const alt = label.replace(/<[^>]*>/g, '');
      if (opener.image) {
        const ref = hooks.ref ? hooks.ref(tail.dest) : null;
        nodes.push({ t: 'html', v: ref && hooks.image ? hooks.image(ref, cfMdText(alt)) : cfMdLinkHtml(tail.dest, alt || 'Image', hooks, true) });
      } else {
        nodes.push({ t: 'html', v: cfMdLinkHtml(tail.dest, label, hooks) });
        // No links inside links
        nodes.forEach(nd => { if (nd.t === 'open' && !nd.image) nd.active = false; });
      }
      i = tail.end;
      continue;
    }
    buf += c;
    i++;
  }
  flush();
  cfMdEmphasis(nodes, 0);
  return cfMdNodesHtml(nodes);
}

// The (dest "title") after a link's closing bracket: { dest, end } or null
function cfMdLinkTail(src, i) {
  if (src[i] !== '(') return null;
  let j = i + 1;
  while (j < src.length && /[ \t\n]/.test(src[j])) j++;
  let dest = '';
  if (src[j] === '<') {
    const close = src.indexOf('>', j + 1);
    if (close < 0 || src.slice(j + 1, close).includes('\n')) return null;
    dest = src.slice(j + 1, close);
    j = close + 1;
  } else {
    let depth = 0;
    const start = j;
    while (j < src.length) {
      const ch = src[j];
      if (ch === '\\' && j + 1 < src.length) { j += 2; continue; }
      if (/\s/.test(ch)) break;
      if (ch === '(') depth++;
      if (ch === ')') { if (depth === 0) break; depth--; }
      j++;
    }
    dest = src.slice(start, j).replace(/\\([!-/:-@[-`{-~])/g, '$1');
  }
  while (j < src.length && /[ \t\n]/.test(src[j])) j++;
  const q = src[j];
  if (q === '"' || q === "'" || q === '(') {
    const end = src.indexOf(q === '(' ? ')' : q, j + 1);
    if (end < 0) return null;
    j = end + 1;
    while (j < src.length && /[ \t\n]/.test(src[j])) j++;
  }
  if (src[j] !== ')') return null;
  return { dest, end: j + 1 };
}

// A link with a safe address: http, https, mailto or a relative path; any other address shows its text only.
// A path into the export's files folder becomes a file chip (hooks.file).
function cfMdLinkHtml(dest, labelHtml, hooks, image) {
  const ref = !image && hooks && hooks.ref ? hooks.ref(dest) : null;
  if (ref && hooks.file) return hooks.file(ref, labelHtml);
  const href = String(dest || '').trim();
  const external = /^(?:https?:|mailto:)/i.test(href);
  const relative = !/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('//') && href !== '';
  if (!external && !relative) return labelHtml;
  if (href.startsWith('#')) return `<a href="${cfMdEscape(href)}">${labelHtml}</a>`;
  return `<a href="${cfMdEscape(href)}" target="_blank" rel="noopener noreferrer"${image ? ' class="cf-md-imglink"' : ''}>${labelHtml}</a>`;
}

// CommonMark's emphasis pass over the delimiter runs from bottom: pairs openers with closers into em, strong and del
function cfMdEmphasis(nodes, bottom) {
  let c = bottom;
  while (c < nodes.length) {
    const closer = nodes[c];
    if (closer.t !== 'delim' || !closer.close) { c++; continue; }
    let o = c - 1;
    let found = -1;
    while (o >= bottom) {
      const op = nodes[o];
      if (op.t === 'delim' && op.ch === closer.ch && op.open && op.n > 0) {
        const odd = (op.open && op.close) || (closer.open && closer.close);
        if (closer.ch === '~' ? op.n === closer.n : !(odd && (op.orig + closer.orig) % 3 === 0 && (op.orig % 3 || closer.orig % 3))) { found = o; break; }
      }
      o--;
    }
    if (found < 0) {
      if (!closer.open) closer.close = false;
      c++;
      continue;
    }
    const opener = nodes[found];
    const use = closer.ch === '~' ? 2 : (opener.n >= 2 && closer.n >= 2 ? 2 : 1);
    const tag = closer.ch === '~' ? 'del' : use === 2 ? 'strong' : 'em';
    opener.n -= use;
    closer.n -= use;
    // As no later delimiter can pair with them, the delimiters between the pair become plain text
    for (let k = found + 1; k < c; k++) if (nodes[k].t === 'delim') nodes[k] = { t: 'text', v: nodes[k].ch.repeat(nodes[k].n) };
    nodes.splice(c, 0, { t: 'html', v: `</${tag}>` });
    nodes.splice(found + 1, 0, { t: 'html', v: `<${tag}>` });
    c += 2;
    if (opener.n === 0) { nodes.splice(found, 1); c--; }
    if (closer.n === 0) { nodes.splice(c, 1); }
  }
}

// inLink: text inside a link label gets no links of its own
function cfMdNodesHtml(nodes, inLink) {
  return nodes.map(nd => {
    if (nd.t === 'html') return nd.v;
    if (nd.t === 'delim') return nd.ch.repeat(nd.n);
    if (nd.t === 'open') return nd.image ? '![' : '[';
    return cfMdAutolinks(nd.v, inLink);
  }).join('');
}

// Plain text with entities decoded, escaped, and bare web addresses as links unless plain is set
function cfMdAutolinks(text, plain) {
  const decoded = String(text).replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return Object.prototype.hasOwnProperty.call(CF_MD_ENTITIES, e) ? CF_MD_ENTITIES[e] : m;
  });
  if (plain) return cfMdEscape(decoded);
  const re = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(decoded))) {
    let url = m[0];
    // Trailing punctuation and an unmatched closing parenthesis belong to the sentence
    while (/[.,:;!?'*_~]$/.test(url) || (url.endsWith(')') && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length)) url = url.slice(0, -1);
    out += cfMdEscape(decoded.slice(last, m.index));
    const href = /^www\./i.test(url) ? 'http://' + url : url;
    out += `<a href="${cfMdEscape(href)}" target="_blank" rel="noopener noreferrer">${cfMdEscape(url)}</a>`;
    last = m.index + url.length;
    re.lastIndex = last;
  }
  return out + cfMdEscape(decoded.slice(last));
}

// Text of an HTML label: tags removed and the escapes undone, for an image's alt text
function cfMdText(html) {
  return String(html).replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}
