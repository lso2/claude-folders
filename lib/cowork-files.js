// lib/cowork-files.js
// Lists the files of a Cowork or Claude Code session export: the files a person attached, the images in the session's
// prompts and tool results, and the files Claude sent with SendUserFile. Each item carries the keys the markdown names
// it by (lib/file-refs.js).
// Loaded by the claude.ai content scripts and the offscreen writer, after lib/chat-files.js.
// Globals: cfCoworkFileItems
// Depends on: lib/file-names.js, lib/file-refs.js, lib/chat-files.js (cfFileItemList, cfBlockFileItems, cfPreviewUrl)
// Notes: docs/notes/lib/cowork-files.js.md

// An attached file is { file_name, file_uuid, is_image }. An image with a file_uuid is downloaded from its preview in the
// organization's files; an attached image without one is saved from the prompt's base64 image block, matched in order
// as lib/cowork-markdown.js coworkPromptMessage matches them. Any other attached file stays on claude.ai. A file Claude
// sent ({ file_uuid, isImage, path } in its tool_use_result) is downloaded when it is an image and stays on claude.ai
// otherwise; a file sent again under the same name keeps its last version. A subagent's events are left out, as in
// the markdown.
function cfCoworkFileItems(events, orgId) {
  const ordered = (events || []).slice().sort((a, b) => Number(a.sequence_num) - Number(b.sequence_num));
  const list = cfFileItemList();
  const sent = new Map();
  const sendIds = new Set();
  for (const event of ordered) {
    const payload = event.payload || {};
    if (payload.parent_tool_use_id) continue;
    const blocks = Array.isArray(payload.message && payload.message.content) ? payload.message.content.filter(Boolean) : [];
    blocks.forEach(b => { if (b.type === 'tool_use' && b.name === 'SendUserFile') sendIds.add(b.id); });
    const result = payload.tool_use_result;
    if (result && Array.isArray(result.attachments) && blocks.some(b => b.type === 'tool_result' && sendIds.has(b.tool_use_id))) {
      result.attachments.filter(a => a && a.path).forEach(a => {
        const path = 'outputs/' + cfSafeFileName(String(a.path).split('/').pop(), 'file');
        sent.set(path, a.isImage && a.file_uuid && orgId
          ? { keys: [cfSentKey(a.path)], path, url: cfPreviewUrl(orgId, a.file_uuid), size: null, at: null, fixExtension: true }
          : { keys: [cfSentKey(a.path)], path, elsewhere: true });
      });
    }
    const prompt = event.event_type === 'user' && event.source === 'client';
    const attached = prompt ? (payload.file_attachments || []).filter(Boolean) : [];
    if (!attached.length) {
      cfBlockFileItems(blocks, orgId, list, prompt ? 'uploads' : 'images');
      continue;
    }
    const images = blocks.filter(b => b.type === 'image' && b.source && b.source.type === 'base64' && typeof b.source.data === 'string');
    let imageAt = 0;
    attached.forEach(att => {
      const image = att.is_image ? images[imageAt++] : null;
      const path = 'uploads/' + cfSafeFileName(att.file_name, `attachment-${list.items.length + 1}`);
      const keys = [att.file_uuid ? cfUploadKey(att.file_uuid) : '', image ? cfDataKey(image.source.data) : ''].filter(Boolean);
      if (att.is_image && att.file_uuid && orgId) list.add({ keys, path, url: cfPreviewUrl(orgId, att.file_uuid), size: null, at: null, fixExtension: true });
      else if (image) list.add({ keys, path, base64: image.source.data });
      else list.add({ keys, path, elsewhere: true });
    });
    cfBlockFileItems(images.slice(imageAt), orgId, list, 'uploads');
  }
  sent.forEach(item => list.add(item));
  return cfUniquePaths(list.items);
}
