// lib/export-state.js
// Records which file each export was written to and what state the conversation was in then.
// Loaded by the content scripts, the popup, the organizer and the settings page. The offscreen writer has no chrome.storage.
// Globals: recordExports, recordExportChecks, loadExportRecord, loadExportRecords, adoptExportRecords
// Depends on: lib/storage-keys.js (EXPORTED_CHATS_KEY, EXPORT_STATE_KEY)
// Notes: docs/notes/lib/export-state.js.md

// entries: [{ chatId, filename, mark, format, sourceUpdatedAt }]. The mark is a chat's current leaf message id or a
// Cowork session's newest turn event number. format is the EXPORT_FORMAT the file was written in
// (lib/chat-markdown.js). sourceUpdatedAt is the conversation's own time when it was read for the export, and exportedAt the
// time its file was written. An entry without a filename stamps the time only.
async function recordExports(entries) {
  const list = (entries || []).filter(entry => entry && entry.chatId);
  if (!list.length) return;
  const stored = await chrome.storage.local.get([EXPORTED_CHATS_KEY, EXPORT_STATE_KEY]);
  const times = stored[EXPORTED_CHATS_KEY] || {};
  const state = stored[EXPORT_STATE_KEY] || {};
  const now = new Date().toISOString();
  for (const entry of list) {
    times[entry.chatId] = now;
    if (entry.filename) state[entry.chatId] = { filename: entry.filename, mark: entry.mark || null, format: entry.format || null, sourceUpdatedAt: entry.sourceUpdatedAt || null, exportedAt: now };
  }
  await chrome.storage.local.set({ [EXPORTED_CHATS_KEY]: times, [EXPORT_STATE_KEY]: state });
}

// entries: [{ chatId, at }]. at is the conversation's listed activity time when its newest turn was read
// and found to be the recorded one. A later listing time than at is read again (content/cf-export-run.js).
async function recordExportChecks(entries) {
  const list = (entries || []).filter(entry => entry && entry.chatId && entry.at);
  if (!list.length) return;
  const stored = await chrome.storage.local.get(EXPORT_STATE_KEY);
  const state = stored[EXPORT_STATE_KEY] || {};
  for (const entry of list) {
    if (state[entry.chatId]) state[entry.chatId].checkedAt = String(entry.at);
  }
  await chrome.storage.local.set({ [EXPORT_STATE_KEY]: state });
}

// The record for one conversation, or null. An export stamped with its time only has no
// filename and no mark.
async function loadExportRecord(chatId) {
  const stored = await chrome.storage.local.get([EXPORTED_CHATS_KEY, EXPORT_STATE_KEY]);
  const record = (stored[EXPORT_STATE_KEY] || {})[chatId];
  if (record) return record;
  const time = (stored[EXPORTED_CHATS_KEY] || {})[chatId];
  return time ? { filename: null, mark: null, exportedAt: time } : null;
}

// Every conversation's record by chat id, read once for a whole export run
async function loadExportRecords() {
  const stored = await chrome.storage.local.get(EXPORT_STATE_KEY);
  return stored[EXPORT_STATE_KEY] || {};
}

// entries: [{ chatId, filename, mark, format, exportedAt }] for export files found current on disk with no record of
// their own in this browser: written by another browser profile, or recorded in a storage since cleared. exportedAt
// is the file's modified time, and mark the turn the file holds, or null. foundOnDisk tells the activity log these
// records from exports (lib/activity-watch.js).
async function adoptExportRecords(entries) {
  const list = (entries || []).filter(entry => entry && entry.chatId && entry.filename && entry.exportedAt);
  if (!list.length) return;
  const stored = await chrome.storage.local.get([EXPORTED_CHATS_KEY, EXPORT_STATE_KEY]);
  const times = stored[EXPORTED_CHATS_KEY] || {};
  const state = stored[EXPORT_STATE_KEY] || {};
  for (const entry of list) {
    times[entry.chatId] = entry.exportedAt;
    state[entry.chatId] = { filename: entry.filename, mark: entry.mark || null, format: entry.format || null, exportedAt: entry.exportedAt, foundOnDisk: true };
  }
  await chrome.storage.local.set({ [EXPORTED_CHATS_KEY]: times, [EXPORT_STATE_KEY]: state });
}
