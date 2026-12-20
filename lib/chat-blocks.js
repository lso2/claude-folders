// lib/chat-blocks.js
// Writes one content block of a chat message as export markdown: thinking, tool calls and their results, images and
// documents, and any other block as its JSON. Files are written as cf-file: references (lib/file-refs.js).
// Loaded by the claude.ai content scripts and the offscreen writer, after lib/file-refs.js.
// Globals: CF_BODY_FIELDS, CF_DETAIL_FIELDS, CF_DATA_TEXT_MIN, cfFence, cfSummaryText, cfDetailsBlock, cfJsonText,
//          cfInputBody, cfToolDetail, cfPresentedRefs, cfSourceRef, mdThinkingText, mdToolUseText, mdToolResultText,
//          mdOtherBlockText, mdBlockToText
// Depends on: lib/file-refs.js, lib/file-names.js (CF_ARTIFACT_TYPE_EXT)
// Notes: docs/notes/lib/chat-blocks.js.md

// The input fields that hold a tool's main text, shown as code in the tool's details
const CF_BODY_FIELDS = ['content', 'file_text', 'code', 'widget_code', 'html', 'svg'];
// The input fields that name what a tool call acted on, in the order the summary takes them
const CF_DETAIL_FIELDS = ['title', 'query', 'command', 'url', 'path', 'file_path', 'filepaths', 'files', 'pattern', 'description',
  'caption', 'subject', 'prompt', 'id', 'taskId'];
// A data field this long in a block's JSON is written as its length
const CF_DATA_TEXT_MIN = 1000;

// A tilde fence longer than any run of tildes in the text, so the text cannot close it
function cfFence(text, lang) {
  const body = String(text == null ? '' : text);
  const longest = (body.match(/~+/g) || []).reduce((n, run) => Math.max(n, run.length), 0);
  const fence = '~'.repeat(Math.max(4, longest + 1));
  return `${fence}${String(lang || '').replace(/[^A-Za-z0-9_+#.-]/g, '')}\n${body}\n${fence}`;
}

function cfSummaryText(text) {
  return String(text).replace(/\s+/g, ' ').trim()
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// A details block the offline view reads by its class: paste, thinking, tool, result or other. Empty parts are left out.
function cfDetailsBlock(kind, summary, parts) {
  const body = parts.filter(Boolean).join('\n\n');
  return `<details class="cf-${kind}">\n<summary>${cfSummaryText(summary)}</summary>\n\n${body}\n\n</details>`;
}

// A value as JSON, with each long data field written as its length (the data itself is saved as a file when it is one)
function cfJsonText(value) {
  return JSON.stringify(value, (key, v) => (key === 'data' && typeof v === 'string' && v.length >= CF_DATA_TEXT_MIN
    ? `[${v.length} characters of data]` : v), 2);
}

// The main text of a tool's input and the language it is shown in: { field, text, lang } or null
function cfInputBody(input) {
  const field = CF_BODY_FIELDS.find(name => typeof input[name] === 'string' && input[name].length);
  if (!field) return null;
  const ext = /\.([A-Za-z0-9]{1,10})$/.exec(String(input.path || input.file_path || input.title || ''));
  return { field, text: input[field], lang: input.language || (ext ? ext[1] : '') || CF_ARTIFACT_TYPE_EXT[input.type] || '' };
}

// The first line of the first field that names what the call acted on, at most 200 characters
function cfToolDetail(input) {
  for (const name of CF_DETAIL_FIELDS) {
    // A list of paths reads as its file names
    const value = Array.isArray(input[name]) ? input[name].map(v => String(v).split('/').pop()).join(', ') : input[name];
    if (typeof value !== 'string' && typeof value !== 'number') continue;
    const line = String(value).split('\n').map(l => l.trim()).find(Boolean);
    if (line) return line.slice(0, 200);
  }
  return '';
}

// The files a tool call shows the person: present_files (a chat's files on Claude's computer), SendUserFile (a Cowork
// session's files) and each version of an artifact. Each is its own line, an image as a picture.
function cfPresentedRefs(block) {
  const input = block.input || {};
  const paths = (list) => (Array.isArray(list) ? list : []).filter(p => typeof p === 'string' && p);
  if (block.name === 'present_files') {
    return paths(input.filepaths).map(p => cfRefLink(p.split('/').pop(), cfComputerKey(p), CF_IMAGE_NAME.test(p)));
  }
  if (block.name === 'SendUserFile') {
    return paths(input.files).map(p => cfRefLink(p.split('/').pop(), cfSentKey(p), CF_IMAGE_NAME.test(p)));
  }
  if (block.name === 'artifacts' && (input.id || input.title)) {
    return [cfRefLink(input.title || input.id, cfArtifactKey(String(input.id || input.title)), false)];
  }
  return [];
}

// An image or document item's reference: base64 data is saved by its key, a file_uuid and an address on claude.ai are
// downloaded, and an address elsewhere on the web stays a link. null when the item holds none of them.
function cfSourceRef(item, label, image) {
  const source = item.source || {};
  if (typeof source.data === 'string' && source.data && source.type === 'base64') return cfRefLink(label, cfDataKey(source.data), image);
  const uuid = item.file_uuid || source.file_uuid;
  if (uuid) return cfRefLink(label, cfUploadKey(uuid), image);
  const url = String(source.url || item.url || '');
  if (/^https:\/\/claude\.ai\//.test(url) || url.startsWith('/api/')) return cfRefLink(label, cfUrlKey(url), image);
  if (/^https?:\/\//.test(url)) return cfWebLink(label, url, image);
  return null;
}

function mdThinkingText(block) {
  // A line that would end the details block early is indented, and reads the same
  const text = String(block.thinking || '').replace(/^<\/details>$/gm, ' </details>').trim();
  return text ? cfDetailsBlock('thinking', 'Thinking', [text]) : '';
}

// The call's name and detail, its main text as code, the rest of its input as JSON, then the files it shows
function mdToolUseText(block) {
  const input = block.input && typeof block.input === 'object' ? block.input : { input: block.input };
  const name = block.name || 'tool';
  // An artifact's update names no title, and its id names the artifact
  const detail = name === 'artifacts' ? String(input.title || input.id || '') : cfToolDetail(input);
  const body = cfInputBody(input);
  const rest = Object.assign({}, input);
  if (body) delete rest[body.field];
  const details = cfDetailsBlock('tool', detail ? `${name}: ${detail}` : name, [
    body ? cfFence(body.text, body.lang) : '',
    Object.keys(rest).length ? cfFence(cfJsonText(rest), 'json') : ''
  ]);
  return [details].concat(cfPresentedRefs(block)).join('\n\n');
}

// The result's text as code, its web links as a list, its images, and any other item as JSON. A file on Claude's
// computer that the result names is shown after the details, as present_files shows its files.
function mdToolResultText(block) {
  const items = Array.isArray(block.content) ? block.content : [block.content];
  const texts = [];
  const lines = [];
  const others = [];
  const shown = [];
  for (const item of items) {
    if (item == null || item === '') continue;
    if (typeof item !== 'object') texts.push(String(item));
    else if (item.type === 'text') texts.push(String(item.text || ''));
    else if (item.type === 'image' || item.type === 'document') {
      const ref = cfSourceRef(item, item.title || item.name || (item.type === 'image' ? 'Image' : 'Document'), item.type === 'image');
      if (ref) lines.push(ref);
      else others.push(item);
    } else if (item.type === 'local_resource' && item.file_path) {
      if (block.name !== 'present_files') shown.push(cfRefLink(item.name || item.file_path.split('/').pop(), cfComputerKey(item.file_path), CF_IMAGE_NAME.test(item.file_path)));
    } else if (typeof item.url === 'string' && /^https?:\/\//.test(item.url)) {
      lines.push('- ' + cfWebLink(item.title || item.url, item.url, false));
    } else {
      others.push(item);
    }
  }
  const text = texts.filter(t => t.trim()).join('\n\n');
  // A result with nothing to show, such as present_files once its files are shown, is left out
  if (!text && !others.length && !lines.length && !block.is_error) return shown.join('\n\n');
  const details = cfDetailsBlock('result', block.is_error ? 'Error' : 'Result', [
    text ? cfFence(text, 'text') : '',
    others.length ? cfFence(cfJsonText(others), 'json') : '',
    lines.join('\n')
  ]);
  return [details].concat(shown).join('\n\n');
}

// A block of a type this exporter has no form for, as its JSON
function mdOtherBlockText(block) {
  const rest = Object.assign({}, block);
  delete rest.type;
  return cfDetailsBlock('other', block.type || 'block', [Object.keys(rest).length ? cfFence(cfJsonText(rest), 'json') : '']);
}

function mdBlockToText(block) {
  if (typeof block === 'string') return block;
  if (!block || typeof block !== 'object') return '';
  if (block.type === 'text') return block.text || '';
  if (block.type === 'thinking') return mdThinkingText(block);
  if (block.type === 'tool_use') return mdToolUseText(block);
  if (block.type === 'tool_result') return mdToolResultText(block);
  if (block.type === 'code') return cfFence(block.text || block.code || '', block.language || '');
  if (block.type === 'image' || block.type === 'document') {
    const source = block.source || {};
    const label = block.title || block.name || (block.type === 'image' ? 'Image' : 'Document');
    if (block.type === 'document' && source.type === 'text' && typeof source.data === 'string') {
      return cfDetailsBlock('paste', `${label} \u00b7 ${source.data.length.toLocaleString('en-US')} characters`, [cfFence(source.data, 'text')]);
    }
    return cfSourceRef(block, label, block.type === 'image') || `*[${block.type === 'image' ? 'Image' : 'File'}: ${cfRefLabel(label, 'file')}, not saved]*`;
  }
  return mdOtherBlockText(block);
}
