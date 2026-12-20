// lib/chat-files.js
// Lists the files of a chat export: its attachments' text, its artifacts, the files on Claude's computer, its uploads,
// and the images and documents its messages and tool results hold. Each item carries the keys the markdown names it by.
// Loaded by the claude.ai content scripts and the offscreen writer, after lib/file-names.js and lib/file-refs.js.
// Globals: cfArtifactsOf, cfListComputerFiles, cfUploadUrl, cfPreviewUrl, cfFileItemList, cfBlockFileItems, cfChatFileItems
// Depends on: lib/file-names.js, lib/file-refs.js
// Notes: docs/notes/lib/chat-files.js.md

// The last version of each artifact of the artifacts tool: create and rewrite give its text, update replaces the first
// occurrence of old_str with new_str. Returns [{ id, title, type, language, text }] in the order the artifacts appeared.
function cfArtifactsOf(messages) {
  const byId = new Map();
  for (const msg of messages || []) {
    for (const block of Array.isArray(msg.content) ? msg.content : []) {
      if (!block || block.type !== 'tool_use' || block.name !== 'artifacts' || !block.input) continue;
      const input = block.input;
      const id = String(input.id || input.title || 'artifact');
      const known = byId.get(id);
      if (input.command === 'update') {
        if (!known || typeof input.old_str !== 'string' || typeof input.new_str !== 'string') continue;
        const at = known.text.indexOf(input.old_str);
        if (at >= 0) known.text = known.text.slice(0, at) + input.new_str + known.text.slice(at + input.old_str.length);
        continue;
      }
      if (typeof input.content !== 'string') continue;
      byId.set(id, {
        id,
        title: String(input.title || (known && known.title) || id),
        type: String(input.type || (known && known.type) || ''),
        language: String(input.language || (known && known.language) || ''),
        text: input.content
      });
    }
  }
  return Array.from(byId.values());
}

// The files of a chat on Claude's computer: [{ source, path, url, size, at, chatFileUuid }], source being the path on
// Claude's computer. The list answers { files: [paths], files_metadata: [{ path, size, content_type, created_at,
// custom_metadata }] }; an upload's custom_metadata.chat_file_uuid is the file_uuid of its entry in the chat's files.
async function cfListComputerFiles(orgId, conversationId) {
  const base = `https://claude.ai/api/organizations/${encodeURIComponent(orgId)}/conversations/${encodeURIComponent(conversationId)}/wiggle`;
  const res = await fetch(`${base}/list-files`, { credentials: 'include' });
  if (!res.ok) throw new Error(`the file list answered ${res.status}`);
  const body = await res.json();
  const meta = new Map((Array.isArray(body.files_metadata) ? body.files_metadata : []).filter(m => m && m.path).map(m => [m.path, m]));
  const paths = Array.isArray(body.files) ? body.files : Array.from(meta.keys());
  return paths.filter(path => typeof path === 'string' && path).map(path => {
    const m = meta.get(path) || {};
    return {
      source: path,
      path: cfComputerPath(path),
      url: `${base}/download-file?path=${encodeURIComponent(path)}`,
      size: Number.isFinite(Number(m.size)) ? Number(m.size) : null,
      at: m.created_at || null,
      chatFileUuid: (m.custom_metadata && m.custom_metadata.chat_file_uuid) || null
    };
  });
}

// The address of an uploaded image or document as the chat answers it: a document's own file, else its preview
function cfUploadUrl(file) {
  const doc = file.file_kind === 'document' && file.document_asset && file.document_asset.url;
  const url = doc || (file.preview_asset && file.preview_asset.url) || file.preview_url || '';
  if (!url) return '';
  return /^https:\/\//.test(url) ? url : 'https://claude.ai' + (url.startsWith('/') ? '' : '/') + url;
}

// The address of an image in the organization's files, the address Claude's page shows a chat image from
function cfPreviewUrl(orgId, fileUuid) {
  return `https://claude.ai/api/${encodeURIComponent(orgId)}/files/${encodeURIComponent(fileUuid)}/preview`;
}

// An item list that keeps the first item of each key: an item whose keys were all seen before is left out, and the
// keys of an item kept are marked seen. images counts the image-<n> names given out in each folder.
function cfFileItemList() {
  const items = [];
  const seen = new Set();
  return {
    items,
    images: new Map(),
    seen: key => seen.has(key),
    add(item) {
      if (item.keys.length && item.keys.every(key => seen.has(key))) return;
      item.keys.forEach(key => seen.add(key));
      items.push(item);
    }
  };
}

// The images and documents the blocks hold, their tool results' items included: base64 data is saved from the text,
// and a file_uuid or an address on claude.ai is downloaded. Images go to <folder>/image-<n>, documents to files/.
function cfBlockFileItems(blocks, orgId, list, folder) {
  const visit = (item) => {
    if (!item || typeof item !== 'object' || (item.type !== 'image' && item.type !== 'document')) return;
    const source = item.source || {};
    const image = item.type === 'image';
    const number = () => list.images.set(folder, (list.images.get(folder) || 0) + 1).get(folder);
    const named = (ext) => image ? `${folder}/image-${number()}.${ext}`
      : 'files/' + cfSafeFileName(item.title || item.name, `document-${list.items.length + 1}.${ext}`);
    if (source.type === 'base64' && typeof source.data === 'string' && source.data) {
      const key = cfDataKey(source.data);
      if (!list.seen(key)) list.add({ keys: [key], path: named(CF_MIME_EXT[source.media_type] || (image ? 'png' : 'bin')), base64: source.data });
      return;
    }
    const uuid = item.file_uuid || source.file_uuid;
    const url = String(source.url || item.url || '');
    const key = uuid ? cfUploadKey(uuid) : (/^https:\/\/claude\.ai\//.test(url) || url.startsWith('/api/')) ? cfUrlKey(url) : null;
    if (!key || list.seen(key) || (uuid && !orgId)) return;
    list.add({ keys: [key], path: named('png'), url: uuid ? cfPreviewUrl(orgId, uuid) : (url.startsWith('/') ? 'https://claude.ai' + url : url),
      size: null, at: null, fixExtension: true });
  };
  for (const block of blocks || []) {
    if (!block || typeof block !== 'object') continue;
    visit(block);
    if (block.type === 'tool_result') (Array.isArray(block.content) ? block.content : [block.content]).forEach(visit);
  }
}

// The files of a chat export, in the order they appeared: { path, text } for attachment text and artifacts,
// { path, base64 } for images held in the chat, and { path, url, size, at, fixExtension } for the files to download,
// each with its keys. A pasted text has no name and is saved as pasted-text-<n>.txt. The files on Claude's computer are
// listed for a chat with is_wiggle_enabled, and an upload listed there is not downloaded again from its preview. A list
// that could not be read adds { keys: [], unlisted: true }, and the export is written again by the next sync.
async function cfChatFileItems(data, orgId) {
  const messages = (data && data.chat_messages) || [];
  const list = cfFileItemList();
  let pasted = 0;
  messages.forEach((msg, m) => (msg.attachments || []).forEach((att, a) => {
    if (!att || typeof att.extracted_content !== 'string' || !att.extracted_content) return;
    let name = String(att.file_name || '').trim();
    if (!name) {
      pasted += 1;
      name = `pasted-text-${pasted}.txt`;
    } else if (!CF_TEXT_NAME.test(name)) {
      name += '.txt';
    }
    list.add({ keys: [`attachment:${m}:${a}`], path: 'attachments/' + cfSafeFileName(name, `attachment-${list.items.length + 1}.txt`), text: att.extracted_content });
  }));
  cfArtifactsOf(messages).forEach(artifact => list.add({ keys: [cfArtifactKey(artifact.id)], path: 'artifacts/' + cfArtifactFileName(artifact), text: artifact.text }));
  if (data && data.is_wiggle_enabled && orgId && data.uuid) {
    try {
      for (const file of await cfListComputerFiles(orgId, data.uuid)) {
        const keys = [cfComputerKey(file.source)].concat(file.chatFileUuid ? [cfUploadKey(file.chatFileUuid)] : []);
        list.add({ keys, path: file.path, url: file.url, size: file.size, at: file.at });
      }
    } catch (e) {
      console.log('[EXPORT FILES] The files on Claude\'s computer for', data.uuid, 'were not listed:', e.message);
      list.add({ keys: [], path: '', unlisted: true });
    }
  }
  for (const msg of messages) {
    for (const file of [].concat(msg.files || [], msg.files_v2 || [])) {
      if (!file || !file.file_uuid || list.seen(cfUploadKey(file.file_uuid))) continue;
      const url = cfUploadUrl(file) || (file.file_kind === 'image' && orgId ? cfPreviewUrl(orgId, file.file_uuid) : '');
      if (!url) continue;
      const keys = [cfUploadKey(file.file_uuid)].concat(file.path ? [cfComputerKey(file.path)] : []);
      list.add({ keys, path: 'uploads/' + cfSafeFileName(file.file_name, file.file_uuid), url, size: null, at: null, fixExtension: true });
    }
  }
  for (const msg of messages) {
    cfBlockFileItems(Array.isArray(msg.content) ? msg.content : [], orgId, list, msg.sender === 'human' ? 'uploads' : 'images');
  }
  return cfUniquePaths(list.items);
}
