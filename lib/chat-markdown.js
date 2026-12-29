// lib/chat-markdown.js
// Converts Claude conversation and shared-snapshot JSON into markdown export files.
// Loaded by the content scripts, the offscreen writer, the organizer and the popup.
// Globals: sanitizeFilename, exportIdPrefix, exportIdOfFilename, exportPrefixOfFilename, exportSourceId,
//          exportIsOf, exportSavedAt, generateExportFilename,
//          currentBranchMessages, mdAttachmentLines, EXPORT_FORMAT, EXPORT_FORMAT_LINE, EXPORT_STAMP_LINE,
//          exportFormatOfText, formatStamp, messagesToMarkdown, convertToMarkdown, snapshotToMarkdown
// Depends on: lib/chat-blocks.js and lib/file-refs.js for the message text (called at run time)
// Notes: docs/notes/lib/chat-markdown.js.md

function sanitizeFilename(name) {
  return String(name || '')
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, '_')
    .replace(/-+/g, '-')
    .replace(/_+/g, '_')
    .substring(0, 80)
    .trim();
}

// The id prefix is what the export checks match on, so a renamed chat keeps its file.
// Cowork session ids created close together share their first 8 characters, so a
// Cowork export carries the whole session id.
function exportIdPrefix(chatId) {
  const id = String(chatId || 'unknown');
  return /^cse_/i.test(id) ? id : id.substring(0, 8);
}

// The id prefix as written. A Cowork session id keeps its case for the endpoints.
function exportIdOfFilename(name) {
  const match = String(name || '').match(/^(cse_[A-Za-z0-9]+|[a-f0-9]{8})_/i);
  return match ? match[1] : null;
}

// Lowercased, as every check compares it with a lowercased exportIdPrefix
function exportPrefixOfFilename(name) {
  const id = exportIdOfFilename(name);
  return id ? id.toLowerCase() : null;
}

// The full id in an export's header: the Chat ID, the Session ID or the id of the shared link, or null for a text
// without one. Two chats can have the same first 8 characters in their file names.
function exportSourceId(text) {
  const header = String(text || '').split(/\r?\n---\r?\n/, 1)[0];
  const match = /^\*\*(?:Chat|Session) ID:\*\* (\S+)/m.exec(header) || /^\*\*Shared link:\*\* https:\/\/claude\.ai\/share\/([\w-]+)/m.exec(header);
  return match ? match[1] : null;
}

// An export without an id in its header counts as the chat's own by its file name
function exportIsOf(foundId, chatId) {
  return !foundId || foundId === String(chatId);
}

// When the export was saved, as an ISO time: the header's Saved line, which a cleanup of the file adds (lib/clean-files.js),
// else the file's modified time in ms
function exportSavedAt(text, modified) {
  const header = String(text || '').split(/\r?\n---\r?\n/, 1)[0];
  const saved = Date.parse((/^\*\*Saved:\*\* (\S+)/m.exec(header) || [])[1] || '');
  return new Date(Number.isFinite(saved) ? saved : modified).toISOString();
}

function generateExportFilename(chatId, title) {
  return `${exportIdPrefix(chatId)}_${sanitizeFilename(title || 'Untitled')}.md`;
}

// A tree=True conversation holds every branch; the export follows the visible one
function currentBranchMessages(convoData) {
  const all = convoData.chat_messages || [];
  if (!convoData.current_leaf_message_uuid) return all;
  const byId = new Map(all.map(m => [m.uuid, m]));
  const branch = [];
  let uuid = convoData.current_leaf_message_uuid;
  while (uuid && byId.has(uuid) && branch.length < all.length) {
    const msg = byId.get(uuid);
    branch.unshift(msg);
    uuid = msg.parent_message_uuid;
  }
  return branch.length ? branch : all;
}

// A person's attachments and files, written before the message text as Claude's page shows them: an attachment's text
// as a closed card (a paste has no name), and each file as a reference to its saved copy (lib/file-refs.js). A Cowork
// prompt's files carry data_key, the key of the image block that holds their picture (lib/cowork-markdown.js).
function mdAttachmentLines(msg) {
  const lines = [];
  for (const att of msg.attachments || []) {
    const text = typeof att.extracted_content === 'string' ? att.extracted_content : '';
    const name = String(att.file_name || '').trim();
    if (text) lines.push(cfDetailsBlock('paste', `${name || 'Pasted text'} \u00b7 ${text.length.toLocaleString('en-US')} characters`, [cfFence(text, 'text')]));
    else lines.push(`*Attachment: ${cfRefLabel(name, 'file')}*`);
  }
  for (const file of [].concat(msg.files || [], msg.files_v2 || [])) {
    const name = file.file_name || 'file';
    const image = file.file_kind === 'image' || CF_IMAGE_NAME.test(name);
    const key = file.file_uuid ? cfUploadKey(file.file_uuid) : file.path ? cfComputerKey(file.path) : file.data_key || null;
    lines.push(key ? cfRefLink(name, key, image) : `*[${image ? 'Image' : 'File'}: ${cfRefLabel(name, 'file')}, not saved]*`);
  }
  for (const artifact of msg.artifacts || []) {
    lines.push(`<details>\n<summary>Artifact: ${artifact.title || artifact.name || 'Untitled'}</summary>\n\n\`\`\`${artifact.language || ''}\n${artifact.content || ''}\n\`\`\`\n</details>`);
  }
  return lines;
}

// The export format this build writes. Format 2 adds each message's date and time under its heading. Format 3 adds the
// header's Files line, with the chat's attachments, artifacts and files saved beside the export (lib/chat-files.js).
// Format 4 adds the header's Export format line, the pasted text and the images in the messages, and each block of
// Claude's process in a details block (lib/chat-blocks.js). A sync writes an export again when its recorded format is
// another one (content/cf-export-run.js).
const EXPORT_FORMAT = 4;
// The header's last line from format 4 on
const EXPORT_FORMAT_LINE = `**Export format:** ${EXPORT_FORMAT}`;

// A message's date and time line as formatStamp writes it, as "*Nov 4, 2026, 7:11 AM CST*" or "*Nov 4, 2026*"
const EXPORT_STAMP_LINE = /^\*[A-Z][a-z]{2} \d{1,2}, \d{4}(?:, \d{1,2}:\d{2}\s*[AP]M(?:\s+\S+)?)?\*$/;

// The EXPORT_FORMAT of an export file read from its start: the header's Export format line, one less when its Files
// line names files the next export saves. Without that line: 3 when the first message heading is followed by the
// message's date and time and the header has the Files line, 2 without the Files line, 1 without the date and time.
// null when the text holds no message heading.
function exportFormatOfText(text) {
  const head = String(text || '');
  const first = /^## (?:Human|Claude)\n\n([^\n]*)/m.exec(head);
  if (!first) return null;
  const header = head.slice(0, first.index);
  const stated = /^\*\*Export format:\*\* (\d+)/m.exec(header);
  if (stated) return Number(stated[1]) - (/^\*\*Files:\*\* .*saved by the next export/m.test(header) ? 1 : 0);
  if (!EXPORT_STAMP_LINE.test(first[1])) return 1;
  return /^\*\*Files:\*\* /m.test(header) ? 3 : 2;
}

// An ISO time as the date and time in the reader's time zone, as "Oct 30, 2026, 9:22 AM CDT".
// A date with no time, as "2026-10-30", gives the date only. An unreadable value gives ''.
function formatStamp(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
  // A bare date is read as local midnight; new Date('2026-10-30') is UTC midnight, the day before in the Americas
  const when = new Date(dateOnly ? `${text}T00:00:00` : text);
  if (!Number.isFinite(when.getTime())) return '';
  const day = { year: 'numeric', month: 'short', day: 'numeric' };
  return when.toLocaleString('en-US', dateOnly ? day : { ...day, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
}

// A person's attachments and files come before their text, and a reply's after it
function messagesToMarkdown(messages) {
  let md = '';
  for (const msg of messages || []) {
    const human = msg.sender === 'human';
    md += human ? '## Human\n\n' : '## Claude\n\n';
    const stamp = formatStamp(msg.created_at);
    if (stamp) md += `*${stamp}*\n\n`;
    let content = '';
    if (typeof msg.content === 'string') content = msg.content;
    else if (Array.isArray(msg.content)) content = msg.content.map(mdBlockToText).filter(Boolean).join('\n\n');
    if (!content && msg.text) content = Array.isArray(msg.text) ? msg.text.join('\n\n') : String(msg.text);
    const extra = mdAttachmentLines(msg);
    const parts = human ? extra.concat(content.trim()) : [content.trim()].concat(extra);
    md += `${parts.filter(Boolean).join('\n\n')}\n\n---\n\n`;
  }
  return md;
}

function convertToMarkdown(convoData, title, chatIdOverride) {
  const chatId = chatIdOverride || convoData.uuid || '';
  let md = `# ${title || convoData.name || 'Untitled'}\n\n`;
  md += `**Exported:** ${formatStamp(new Date().toISOString())}  \n`;
  md += `**URL:** https://claude.ai/chat/${chatId}  \n`;
  md += `**Chat ID:** ${chatId}  \n`;
  md += `${EXPORT_FORMAT_LINE}\n\n---\n\n`;
  return md + messagesToMarkdown(convoData.chat_messages);
}

// A shared snapshot is a copy of someone else's conversation, so its header names
// the person who shared it and the link it was shared at
function snapshotToMarkdown(snapshot, projectName) {
  const title = snapshot.snapshot_name || 'Shared chat';
  const sharedBy = (snapshot.creator && snapshot.creator.full_name) || snapshot.created_by || 'Unknown';
  let md = `# ${title}\n\n`;
  md += `**Shared by:** ${sharedBy}  \n`;
  if (projectName) md += `**Project:** ${projectName}  \n`;
  md += `**Shared link:** https://claude.ai/share/${snapshot.uuid}  \n`;
  if (snapshot.conversation_uuid) md += `**Original chat ID:** ${snapshot.conversation_uuid}  \n`;
  md += `**Exported:** ${formatStamp(new Date().toISOString())}  \n`;
  md += `${EXPORT_FORMAT_LINE}\n\n---\n\n`;
  return md + messagesToMarkdown(snapshot.chat_messages);
}
