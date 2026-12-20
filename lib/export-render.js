// lib/export-render.js
// The HTML of the offline chat view: the title row with its Views buttons, the header, the messages, Claude's process
// groups, code blocks and paste cards. A section that starts closed is drawn when it is first opened (cfViewLazyHtml).
// Globals: CF_VIEW_PROCESS, CF_VIEW_NOTES, CF_VIEW_MODES, cfViewPageHtml, cfViewTitleHtml, cfViewOpenUrl, cfViewHeadHtml,
//          cfViewMessageHtml, cfViewItemsHtml, cfViewVisibleHtml,
//          cfViewClaudeHtml, cfViewGroupHtml, cfViewGroupCount, cfViewStepHtml, cfViewLazyHtml, cfViewStepBodyHtml,
//          cfViewCodeHtml, cfViewPasteHtml, cfViewPlainHtml, cfViewHooks, cfViewLine, cfViewPlural
// Depends on: lib/view-markdown.js (cfMdRender, cfMdEscape, cfMdFenceOpen, cfMdFenceClose, cfMdAutolinks, cfMdText, cfMdLinkTail),
//             lib/view-files.js (cfViewRefPath, cfViewImageIndex, cfViewThumbHtml, cfViewChipHtml, cfViewMutedChipHtml,
//             cfViewFilesBodyHtml, CF_VIEW_IMAGE_EXT), lib/view-icons.js (cfViewIcon)
// Notes: docs/notes/lib/export-render.js.md

// The items that make up Claude's process; consecutive ones share 1 group, closed at first
const CF_VIEW_PROCESS = new Set(['thinking', 'tool', 'result', 'other', 'note', 'budget']);
const CF_VIEW_NOTES = { 'task-notification': 'Notification', 'local-command-stdout': 'Command output', 'local-command-stderr': 'Command output', 'command-name': 'Command', 'system-reminder': 'Reminder' };
// The Views buttons: [mode, icon, label]
const CF_VIEW_MODES = [['expanded', 'expand', 'Expand all'], ['collapsed', 'collapse', 'Collapse all'], ['default', 'reset', 'Default view']];

// doc: cfChatParse's result. view: the view's state (lib/export-page.js), which collects the closed sections' bodies.
function cfViewPageHtml(doc, title, view) {
  const messages = doc.messages.map(m => cfViewMessageHtml(m, view)).join('');
  const rest = doc.rest ? `<section class="cf-msg cf-msg-claude"><div class="cf-msg-body"><div class="cf-md">${cfMdRender(doc.rest, cfViewHooks(view))}</div></div></section>` : '';
  const empty = messages || rest ? '' : '<p class="cf-empty">This chat has no messages.</p>';
  return cfViewTitleHtml(doc, title, view) + `<div class="cf-page">${cfViewHeadHtml(doc, view)}` +
    `<details class="cf-files" hidden><summary><span class="cf-chev">${cfViewIcon('chevron', 16)}</span>${cfViewIcon('folder', 16)}` +
    `<span class="cf-files-title">Files</span><span class="cf-files-count"></span></summary><div class="cf-lazy"></div></details>` +
    `<div class="cf-chat">${messages}${rest}${empty}</div></div>`;
}

// The title on the left; on the right the Views buttons and the chat's actions. view.openLink adds Open on claude.ai,
// and the host's own actions are added later (lib/export-page.js cfViewAddActions).
function cfViewTitleHtml(doc, title, view) {
  const esc = cfMdEscape;
  const buttons = CF_VIEW_MODES.map(([mode, icon, label]) => `<button type="button" class="cf-mode-btn" data-mode="${mode}" title="${label}">${cfViewIcon(icon, 15)}<span>${label}</span></button>`).join('');
  const url = view.openLink ? cfViewOpenUrl(doc) : '';
  const open = url ? `<a class="cf-action" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="Open on claude.ai">${cfViewIcon('external', 15)}<span>Open on claude.ai</span></a>` : '';
  return `<div class="cf-title-row"><h1 class="cf-title" title="${esc(title)}">${esc(title)}</h1><div class="cf-title-tools">` +
    `<div class="cf-views" role="group" aria-label="Views"><span class="cf-views-label">Views</span><div class="cf-views-btns">${buttons}</div></div>` +
    `<div class="cf-actions">${open}</div></div></div>`;
}

// The chat's address on claude.ai from the export's header, or '' when it has none
function cfViewOpenUrl(doc) {
  const link = doc.fields.find(f => (f.label === 'URL' || f.label === 'Shared link') && /^https:\/\/claude\.ai\/\S+$/.test(f.value));
  return link ? link.value : '';
}

// The export's header lines, and the export's file when the host gives it: view.file { text, href }
function cfViewHeadHtml(doc, view) {
  const esc = cfMdEscape;
  const shown = ['Exported', 'Chat ID', 'Session ID', 'Shared by', 'Project', 'Original chat ID'];
  const row = (label, value) => `<div class="cf-head-row"><span class="cf-head-label">${esc(label)}:</span><span class="cf-head-value">${value}</span></div>`;
  let rows = doc.fields.filter(f => shown.includes(f.label) && f.value).map(f => row(f.label, esc(f.value))).join('');
  const file = view.file;
  if (file && file.text) rows += row('File', file.href ? `<a class="cf-head-link" href="${esc(file.href)}" target="_blank" rel="noopener">${esc(file.text)}</a>` : esc(file.text));
  return rows ? `<header class="cf-head"><div class="cf-head-rows">${rows}</div></header>` : '';
}

// A closed message shows the first line of its words beside its role
function cfViewMessageHtml(msg, view) {
  const human = msg.role === 'human';
  const first = msg.items.find(it => it.k === 'text');
  const preview = first ? cfViewLine(first.text.replace(/\*\*|__|`/g, '').replace(/^\s*(?:#+|[-*+]|\d+\.)\s+/, ''), 160) : '';
  return `<details class="cf-msg ${human ? 'cf-msg-human' : 'cf-msg-claude'}" open><summary class="cf-msg-head">` +
    `<span class="cf-chev">${cfViewIcon('chevron', 16)}</span><span class="cf-role-icon">${cfViewIcon(human ? 'human' : 'claude', 15)}</span>` +
    `<span class="cf-msg-role">${human ? 'Human' : 'Claude'}</span><span class="cf-msg-preview">${cfMdEscape(preview)}</span>` +
    `${msg.stamp ? `<time class="cf-msg-time">${cfMdEscape(msg.stamp)}</time>` : ''}` +
    `</summary><div class="cf-msg-body">${cfViewItemsHtml(msg.items, msg.role, view)}</div></details>`;
}

// Consecutive process items form 1 group; consecutive files and file notes share 1 row
function cfViewItemsHtml(items, role, view) {
  let out = '';
  let group = [];
  let row = '';
  const flush = () => {
    if (group.length) out += cfViewGroupHtml(group, view);
    if (row) out += `<div class="cf-attach">${row}</div>`;
    group = [];
    row = '';
  };
  for (const it of items) {
    if (CF_VIEW_PROCESS.has(it.k)) {
      if (row) flush();
      group.push(it);
      continue;
    }
    if (it.k === 'chip' || it.k === 'ref') {
      if (group.length) flush();
      row += cfViewVisibleHtml(it, role, view);
      continue;
    }
    flush();
    out += cfViewVisibleHtml(it, role, view);
  }
  flush();
  return out || '<p class="cf-empty">This message has no text.</p>';
}

function cfViewVisibleHtml(it, role, view) {
  if (it.k === 'text') return role === 'human' ? cfViewPlainHtml(it.text, view) : cfViewClaudeHtml(it.text, view);
  if (it.k === 'paste') return cfViewPasteHtml(it, view);
  if (it.k === 'artifact') return cfViewCodeHtml(view, it.lang, it.text, `Artifact: ${it.title}`);
  if (it.k === 'chip') return cfViewMutedChipHtml(it.kind, it.name, it.note, it.match);
  if (it.k === 'ref') {
    const path = cfViewRefPath(it.dest);
    if (!path) return `<span class="cf-plain">${cfMdAutolinks(it.line)}</span>`;
    return it.image || CF_VIEW_IMAGE_EXT.test(path)
      ? cfViewThumbHtml(view, cfViewImageIndex(view, path, it.label), 'chat')
      : cfViewChipHtml(view, path, it.label);
  }
  return '';
}

// Claude's markdown. Files Claude presented, each a paragraph of 1 link into the files folder, share 1 row.
function cfViewClaudeHtml(text, view) {
  const lines = String(text).split('\n');
  const isRef = (k) => {
    const m = /^(!?)\[([^\]\n]*)\]\(/.exec(lines[k] || '');
    const tail = m ? cfMdLinkTail(lines[k], m[0].length - 1) : null;
    const path = tail && tail.end === lines[k].length ? cfViewRefPath(tail.dest) : null;
    return path ? { image: m[1] === '!' || CF_VIEW_IMAGE_EXT.test(path), label: m[2], path } : null;
  };
  const alone = k => (k === 0 || !lines[k - 1].trim() || isRef(k - 1)) && (k === lines.length - 1 || !lines[k + 1].trim() || isRef(k + 1));
  let out = '';
  let md = [];
  let row = '';
  let fence = null;
  const flushMd = () => {
    if (md.some(l => l.trim())) out += `<div class="cf-md">${cfMdRender(md.join('\n'), cfViewHooks(view))}</div>`;
    md = [];
  };
  const flushRow = () => {
    if (row) out += `<div class="cf-attach">${row}</div>`;
    row = '';
  };
  for (let k = 0; k < lines.length; k++) {
    const line = lines[k];
    if (fence) { md.push(line); if (cfMdFenceClose(line, fence)) fence = null; continue; }
    const ref = !fence && isRef(k);
    if (ref && alone(k)) {
      flushMd();
      row += ref.image ? cfViewThumbHtml(view, cfViewImageIndex(view, ref.path, ref.label), 'chat') : cfViewChipHtml(view, ref.path, ref.label);
      continue;
    }
    if (!line.trim() && row) continue;
    flushRow();
    fence = cfMdFenceOpen(line);
    md.push(line);
  }
  flushMd();
  flushRow();
  return out;
}

// A closed group of Claude's process with a count of what it holds. Its result images join the chat's image list
// now, so the image viewer steps through them in reading order.
function cfViewGroupHtml(items, view) {
  const shown = items.filter(it => it.k !== 'budget');
  if (!shown.length) return '';
  shown.forEach(it => {
    if (it.k !== 'result') return;
    it.images.forEach(img => {
      img.path = cfViewRefPath(img.dest);
      if (img.path) img.index = cfViewImageIndex(view, img.path, img.alt);
    });
  });
  const id = view.lazy.push({ kind: 'process', items: shown }) - 1;
  return `<details class="cf-process" data-lazy="${id}"><summary><span class="cf-chev">${cfViewIcon('chevron', 16)}</span>${cfViewIcon('process', 15)}` +
    `<span class="cf-process-title">Claude's process</span><span class="cf-process-count">${cfMdEscape(cfViewGroupCount(shown))}</span></summary><div class="cf-lazy"></div></details>`;
}

function cfViewPlural(n, single, many) {
  return `${n} ${n === 1 ? single : many}`;
}

function cfViewGroupCount(items) {
  const count = test => items.filter(test).length;
  const thinking = count(it => it.k === 'thinking');
  const tools = count(it => it.k === 'tool');
  const results = count(it => it.k === 'result');
  const errors = count(it => it.k === 'result' && it.error);
  const notes = count(it => it.k === 'note');
  const other = count(it => it.k === 'other');
  const parts = [];
  if (thinking) parts.push(thinking === 1 ? 'Thinking' : cfViewPlural(thinking, 'thinking step', 'thinking steps'));
  if (tools) parts.push(cfViewPlural(tools, 'tool call', 'tool calls'));
  else if (results) parts.push(cfViewPlural(results, 'result', 'results'));
  if (errors) parts.push(cfViewPlural(errors, 'error', 'errors'));
  if (notes) parts.push(cfViewPlural(notes, 'notification', 'notifications'));
  if (other) parts.push(cfViewPlural(other, 'other step', 'other steps'));
  return parts.join(', ');
}

// The first line of a text, cut to max characters
function cfViewLine(text, max) {
  const line = String(text || '').trim().split('\n')[0];
  return line.length > max ? `${line.slice(0, max - 1)}\u2026` : line;
}

// A step inside an open process group: a closed section when it has more to show, else a plain row
function cfViewStepHtml(it, view) {
  const esc = cfMdEscape;
  let icon = 'dot';
  let name = '';
  let meta = '';
  let more = true;
  if (it.k === 'thinking') {
    icon = 'thinking';
    name = 'Thinking';
    meta = cfViewLine(it.text.replace(/\*\*|__|`/g, '').replace(/^\s*(?:#+|[-*+]|\d+\.)\s+/, ''), 140);
    more = !!it.text.trim();
  } else if (it.k === 'tool') {
    icon = 'tool';
    name = it.name;
    meta = cfViewLine(it.detail, 160);
    more = it.bodies.length > 0 || it.detail.includes('\n') || it.detail.length > 160;
  } else if (it.k === 'result') {
    icon = it.error ? 'error' : 'result';
    name = it.error ? 'Error' : 'Result';
    const lines = it.text ? it.text.split('\n').length : 0;
    meta = [lines ? cfViewPlural(lines, 'line', 'lines') : '', it.links.length ? cfViewPlural(it.links.length, 'link', 'links') : '',
      it.images.length ? cfViewPlural(it.images.length, 'image', 'images') : '', it.chips.length ? cfViewPlural(it.chips.length, 'file note', 'file notes') : '']
      .filter(Boolean).join(', ') || 'No text was saved';
    more = !!(lines || it.links.length || it.images.length || it.chips.length);
  } else if (it.k === 'note') {
    icon = 'note';
    name = CF_VIEW_NOTES[it.type] || 'Note';
    meta = cfViewLine(it.label || it.text.replace(/<[^>]+>/g, ' '), 140);
  } else {
    name = it.type === 'Image' ? 'Image' : it.type === 'Document' ? 'Document' : it.type;
    meta = it.type === 'Image' ? 'Not saved in this export' : cfViewLine(it.text, 140);
    more = it.type !== 'Image' && it.type !== 'Document' && !!it.text.trim();
  }
  const head = `${cfViewIcon(icon, 14)}<span class="cf-step-name">${esc(name)}</span>${meta ? `<span class="cf-step-meta">${esc(meta)}</span>` : ''}`;
  if (!more) return `<div class="cf-step cf-step-plain${it.error ? ' cf-step-error' : ''}"><span class="cf-chev cf-chev-none"></span>${head}</div>`;
  const id = view.lazy.push({ kind: 'step', item: it }) - 1;
  return `<details class="cf-step${it.error ? ' cf-step-error' : ''}" data-lazy="${id}"><summary><span class="cf-chev">${cfViewIcon('chevron', 14)}</span>${head}</summary><div class="cf-lazy"></div></details>`;
}

// The body of a closed section, drawn the first time it opens. entry: { kind, ... } from view.lazy.
function cfViewLazyHtml(view, entry) {
  const esc = cfMdEscape;
  if (!entry) return '';
  if (entry.kind === 'process') return `<div class="cf-steps">${entry.items.map(it => cfViewStepHtml(it, view)).join('')}</div>`;
  if (entry.kind === 'step') return cfViewStepBodyHtml(entry.item, view);
  if (entry.kind === 'code') return `<pre class="cf-pre cf-code-pre"><code>${esc(entry.text)}</code></pre>`;
  if (entry.kind === 'paste') return entry.text === undefined ? '<p class="cf-wait">Reading the file...</p>' : `<pre class="cf-pre cf-paste-pre">${esc(entry.text)}</pre>`;
  if (entry.kind === 'files') return cfViewFilesBodyHtml(view, entry.list);
  return '';
}

function cfViewStepBodyHtml(it, view) {
  const esc = cfMdEscape;
  if (it.k === 'thinking') return `<div class="cf-md cf-step-body">${cfMdRender(it.text, cfViewHooks(view))}</div>`;
  if (it.k === 'tool') {
    const detail = it.detail && (it.detail.includes('\n') || it.detail.length > 160) ? `<pre class="cf-pre">${esc(it.detail)}</pre>` : '';
    const bodies = it.bodies.map(b => `${b.lang ? `<div class="cf-pre-label">${esc(b.lang)}</div>` : ''}<pre class="cf-pre">${esc(b.text)}</pre>`).join('');
    return `<div class="cf-step-body">${detail}${bodies}</div>`;
  }
  if (it.k === 'result') {
    const text = it.text ? `<pre class="cf-pre">${esc(it.text)}</pre>` : '';
    const links = it.links.length ? `<ul class="cf-links">${it.links.map(l => `<li>${cfViewIcon('link', 13)}<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.title || l.url)}</a></li>`).join('')}</ul>` : '';
    const images = it.images.map(img => (img.index !== undefined ? cfViewThumbHtml(view, img.index, 'chat') : '')).join('');
    const chips = it.chips.map(c => cfViewMutedChipHtml(c.kind, c.name, c.note, false)).join('');
    return `<div class="cf-step-body">${text}${links}${images || chips ? `<div class="cf-attach">${images}${chips}</div>` : ''}</div>`;
  }
  return `<div class="cf-step-body"><pre class="cf-pre">${esc(it.text)}</pre></div>`;
}

// A code block, closed at first, with its language, line count and Copy. title names an artifact.
function cfViewCodeHtml(view, lang, text, title) {
  const esc = cfMdEscape;
  const id = view.lazy.push({ kind: 'code', lang, text }) - 1;
  const lines = cfViewPlural(text ? text.split('\n').length : 0, 'line', 'lines');
  const label = title || lang || 'Code';
  const meta = title && lang ? `${lang}, ${lines}` : lines;
  return `<details class="cf-code" data-lazy="${id}"><summary><span class="cf-chev">${cfViewIcon('chevron', 16)}</span>${cfViewIcon('code', 15)}` +
    `<span class="cf-code-lang">${esc(label)}</span><span class="cf-code-meta">${esc(meta)}</span>` +
    `<button type="button" class="cf-copy" data-copy="${id}">${cfViewIcon('copy', 14)}<span>Copy</span></button></summary><div class="cf-lazy"></div></details>`;
}

// it: { name, size, text }, or { name, size, path } for a pasted text saved as a file, read when the card opens
function cfViewPasteHtml(it, view) {
  const esc = cfMdEscape;
  const id = view.lazy.push({ kind: 'paste', text: it.text, path: it.path }) - 1;
  return `<details class="cf-paste" data-lazy="${id}"><summary><span class="cf-chev">${cfViewIcon('chevron', 16)}</span>${cfViewIcon('paste', 15)}` +
    `<span class="cf-paste-name">${esc(it.name)}</span><span class="cf-paste-size">${esc(it.size)}</span>` +
    `<button type="button" class="cf-copy" data-copy="${id}">${cfViewIcon('copy', 14)}<span>Copy</span></button></summary><div class="cf-lazy"></div></details>`;
}

// A person's words keep their line breaks; their fenced code becomes code blocks
function cfViewPlainHtml(text, view) {
  const lines = String(text).split('\n');
  let out = '';
  let buf = [];
  const flush = () => {
    while (buf.length && !buf[0].trim()) buf.shift();
    while (buf.length && !buf[buf.length - 1].trim()) buf.pop();
    if (buf.length) out += `<div class="cf-plain">${cfMdAutolinks(buf.join('\n'))}</div>`;
    buf = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const fence = cfMdFenceOpen(lines[i]);
    if (!fence) { buf.push(lines[i]); continue; }
    flush();
    let j = i + 1;
    while (j < lines.length && !cfMdFenceClose(lines[j], fence)) j++;
    out += cfViewCodeHtml(view, fence.lang, lines.slice(i + 1, j).join('\n'));
    i = j;
  }
  flush();
  return out;
}

// The markdown renderer's hooks: code blocks, and links and images into the export's files folder
function cfViewHooks(view) {
  if (!view.hooks) {
    view.hooks = {
      code: (lang, text) => cfViewCodeHtml(view, lang, text),
      ref: dest => { const path = cfViewRefPath(dest); return path ? { path } : null; },
      image: (ref, alt) => cfViewThumbHtml(view, cfViewImageIndex(view, ref.path, alt), 'chat'),
      file: (ref, labelHtml) => (CF_VIEW_IMAGE_EXT.test(ref.path)
        ? cfViewThumbHtml(view, cfViewImageIndex(view, ref.path, cfMdText(labelHtml)), 'chat')
        : cfViewChipHtml(view, ref.path, cfMdText(labelHtml)))
    };
  }
  return view.hooks;
}
