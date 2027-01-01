// lib/long-text.js
// Carries an export's text between the extension's pages in parts, as Chrome refuses a message over 64 MiB.
// Loaded by the claude.ai content scripts, the organizer and the offscreen writer.
// Globals: CF_TEXT_PART, CF_HELD_TEXT_MS, cfHeldTexts, cfTextMessages, cfTakeText, cfTextPartEnd, cfReadExportText
// Depends on: background.js (readExportFile), for cfReadExportText
// Notes: docs/notes/lib/long-text.js.md

// The characters of a part sent, and the bytes of a part read. JSON writes some characters as 6 bytes. A part of nothing
// else is 60 MiB.
const CF_TEXT_PART = 10 * 1024 * 1024;
// Parts held longer than this belong to a text whose sender stopped
const CF_HELD_TEXT_MS = 10 * 60 * 1000;
// The parts taken of each text not complete yet, by the text's id: { parts, at }
const cfHeldTexts = new Map();

// The message fields that carry a text, in the order they are sent: [{ content }] for a text of one part, else
// [{ content, part: { id, number, total } }]. No part ends inside a surrogate pair.
function cfTextMessages(text) {
  if (text.length <= CF_TEXT_PART) return [{ content: text }];
  const parts = [];
  for (let from = 0; from < text.length;) {
    let end = Math.min(from + CF_TEXT_PART, text.length);
    const last = text.charCodeAt(end - 1);
    if (end < text.length && last >= 0xD800 && last <= 0xDBFF) end -= 1;
    parts.push(text.slice(from, end));
    from = end;
  }
  const id = crypto.randomUUID();
  return parts.map((content, i) => ({ content, part: { id, number: i + 1, total: parts.length } }));
}

// The receiver's side: the whole text with its last part, else null. A text missing a part throws.
function cfTakeText(content, part) {
  if (!part) return content;
  cfHeldTexts.forEach((held, id) => { if (Date.now() - held.at > CF_HELD_TEXT_MS) cfHeldTexts.delete(id); });
  const held = cfHeldTexts.get(part.id) || { parts: [], at: 0 };
  held.parts[part.number - 1] = content;
  held.at = Date.now();
  cfHeldTexts.set(part.id, held);
  if (part.number < part.total) return null;
  cfHeldTexts.delete(part.id);
  for (let i = 0; i < part.total; i++) {
    if (typeof held.parts[i] !== 'string') throw new Error(`part ${i + 1} of ${part.total} of the text is missing`);
  }
  return held.parts.join('');
}

// Where the part of a UTF-8 file that starts at from ends: CF_TEXT_PART bytes on, moved back to the start of a character
async function cfTextPartEnd(file, from) {
  const end = from + CF_TEXT_PART;
  if (end >= file.size) return file.size;
  const bytes = new Uint8Array(await file.slice(end - 3, end + 1).arrayBuffer());
  let back = 0;
  while (back < 3 && (bytes[3 - back] & 0xC0) === 0x80) back += 1;
  return end - back;
}

// The whole text of an export file through the background: { success, content }, or { success: false, error }
async function cfReadExportText(filename) {
  let content = '';
  let from = 0;
  let writtenAt = null;
  while (from !== null) {
    const res = await chrome.runtime.sendMessage({ action: 'readExportFile', filename, from });
    if (!res || !res.success) return { success: false, error: (res && res.error) || 'the background answered nothing' };
    if (writtenAt !== null && res.writtenAt !== writtenAt) return { success: false, error: `${filename} was written again during its read` };
    writtenAt = res.writtenAt;
    content += res.content;
    from = res.next || null;
  }
  return { success: true, content };
}
