// content/cf-export-check.js
// Sorts the chats of an export run by their files in chats/ and their export records: current, outdated or missing.
// Globals: CF_TURN_CHECKS_AT_ONCE, CF_STAMP_READS_AT_ONCE, cfLoadExportedFiles, cfRecordSettles, cfReadExportStamps,
//          cfSharedExportFiles, cfOwnExportFiles, cfNewestFile, CF_FILE_TIME_MARGIN_MS, cfFileIsCurrent, cfExportCheck,
//          cfOutdatedTarget, cfOrgIdFor, cfTurnChanged, cfCheckNewestTurns
// Depends on: lib/chat-markdown.js (exportPrefixOfFilename, EXPORT_FORMAT),
//             lib/cowork-api.js (COWORK_PARALLEL_PAGES, isCoworkSessionId, fetchCoworkNewestTurn),
//             background.js (listExports, exportStamps), content/cf-data.js (allChats)
// Notes: docs/notes/content/cf-export-check.js.md

// The number of Cowork sessions read in parallel for their newest turn, equal to the event pages an export reads in parallel
const CF_TURN_CHECKS_AT_ONCE = COWORK_PARALLEL_PAGES;
// Export files named in one request for their modified time and format (lib/export-files.js readExportStamps)
const CF_STAMP_READS_AT_ONCE = 250;

// { byPrefix, files, error }: the export file names in chats/ by lowercased id prefix, and the number of names
// listed. The prefix is unchanged when a chat is renamed. error is the reason the folder was not listed.
async function cfLoadExportedFiles() {
  const byPrefix = new Map();
  let response = null;
  try {
    response = await chrome.runtime.sendMessage({ action: 'listExports' });
  } catch (e) {
    return { byPrefix, files: 0, error: e.message };
  }
  if (!response || !response.success) {
    return { byPrefix, files: 0, error: (response && response.error) || 'the background answered nothing' };
  }
  const names = response.files || [];
  names.forEach(name => {
    const prefix = exportPrefixOfFilename(name);
    if (!prefix) return;
    if (!byPrefix.has(prefix)) byPrefix.set(prefix, []);
    byPrefix.get(prefix).push(name);
  });
  console.log('[EXPORT] Found', names.length, 'files for', byPrefix.size, 'chats in the chats folder');
  return { byPrefix, files: names.length, error: null };
}

// True when the record names one of the chat's files on disk and was written in EXPORT_FORMAT. Without such a record,
// the files themselves are read (cfReadExportStamps): another browser profile may have written them.
function cfRecordSettles(record, names) {
  return !!(record && record.filename && record.format === EXPORT_FORMAT && names.includes(record.filename));
}

// { stamps, error, cancelled }: stamps maps each file name read to { lastModified, format }. opts.waitIfPaused is
// awaited and opts.isCancelled asked before each request, and onCheck shows the count read.
async function cfReadExportStamps(names, opts, onCheck) {
  const stamps = new Map();
  for (let i = 0; i < names.length; i += CF_STAMP_READS_AT_ONCE) {
    if (opts.waitIfPaused) await opts.waitIfPaused();
    if (opts.isCancelled && opts.isCancelled()) return { stamps, error: null, cancelled: true };
    const batch = names.slice(i, i + CF_STAMP_READS_AT_ONCE);
    onCheck(`Reading ${i + batch.length} of ${names.length} export files with no record in this browser`, null);
    let answer = null;
    try {
      answer = await chrome.runtime.sendMessage({ action: 'exportStamps', names: batch });
    } catch (e) {
      return { stamps, error: e.message, cancelled: false };
    }
    if (!answer || !answer.success) return { stamps, error: (answer && answer.error) || 'the background answered nothing', cancelled: false };
    Object.entries(answer.stamps || {}).forEach(([name, stamp]) => stamps.set(name, stamp));
    const unread = Object.entries(answer.unread || {});
    if (unread.length) console.log('[EXPORT]', unread.length, 'export files not read:', unread.slice(0, 3).map(([n, e]) => `${n}: ${e}`).join(' | '));
  }
  return { stamps, error: null, cancelled: false };
}

// The files named in the records of 2 or more chats. Their headers are read before one is used.
function cfSharedExportFiles(records) {
  const seen = new Set();
  const shared = new Set();
  Object.values(records).forEach(record => {
    if (!record || !record.filename) return;
    if (seen.has(record.filename)) shared.add(record.filename);
    seen.add(record.filename);
  });
  return shared;
}

// names without the files of other chats. stamps: cfReadExportStamps' answer, with the id in each file's header.
function cfOwnExportFiles(chatId, names, stamps) {
  return names.filter(name => exportIsOf((stamps.get(name) || {}).id, chatId));
}

// The most recently written of a chat's files: { filename, at, lastModified, format }, or null when none was read
function cfNewestFile(names, stamps) {
  let newest = null;
  for (const name of names) {
    const stamp = stamps.get(name);
    const at = Date.parse((stamp && stamp.lastModified) || '');
    if (Number.isFinite(at) && (!newest || at > newest.at)) newest = { filename: name, at, lastModified: stamp.lastModified, format: stamp.format };
  }
  return newest;
}

// A file with no record was read from claude.ai up to this long before it was written
const CF_FILE_TIME_MARGIN_MS = 2 * 60 * 1000;

// True when the file is in EXPORT_FORMAT and was written CF_FILE_TIME_MARGIN_MS or more after the chat's listed last activity
function cfFileIsCurrent(chat, file) {
  const changed = Date.parse((chat && chat.updatedAt) || '');
  return !!(file && file.format === EXPORT_FORMAT && Number.isFinite(changed) && changed <= file.at - CF_FILE_TIME_MARGIN_MS);
}

// 'current', 'outdated', or 'turn' for a Cowork session whose newest turn decides. No record, or a record in another
// format than EXPORT_FORMAT, is outdated. A chat listed with its leaf message id is outdated when that id is not the
// recorded one. Without both ids, an updatedAt later than the conversation's time at the export and than the last turn
// check is outdated. A record from before 1.9.1 has no such time, and its export time is used.
function cfExportCheck(chat, record) {
  if (!record || record.format !== EXPORT_FORMAT) return 'outdated';
  if (chat && chat.mark && record.mark) return chat.mark === record.mark ? 'current' : 'outdated';
  const changed = Date.parse((chat && chat.updatedAt) || '');
  const seen = Math.max(Date.parse(record.sourceUpdatedAt || record.exportedAt || '') || 0, Date.parse(record.checkedAt || '') || 0);
  if (!(Number.isFinite(changed) && seen > 0 && changed > seen)) return 'current';
  // A Cowork session's activity time also moves with control, rate limit, system and log events
  return isCoworkSessionId(chat.id) && record.mark ? 'turn' : 'outdated';
}

// An outdated export is written over its recorded file when that file is on disk, else over the first file with its id prefix
function cfOutdatedTarget(record, names) {
  return record && record.filename && names.includes(record.filename) ? record.filename : names[0];
}

// Records sent by the popup and organizer carry no organization. The stored record supplies it.
function cfOrgIdFor(chat) {
  if (chat && chat.orgId) return chat.orgId;
  const stored = allChats.find(c => c.id === (chat && chat.id));
  return (stored && stored.orgId) || null;
}

// True when the session's newest user or assistant event is not the recorded mark, or was not read. A session found
// current adds { chatId, at } to checks (lib/export-state.js recordExportChecks).
async function cfTurnChanged(chat, record, checks) {
  try {
    const newest = await fetchCoworkNewestTurn(chat.id, cfOrgIdFor(chat));
    if (!newest || newest.mark !== record.mark) return true;
    checks.push({ chatId: String(chat.id), at: chat.updatedAt });
    return false;
  } catch (e) {
    console.log('[EXPORT] Newest turn of', chat.id, 'not read:', e.message);
    return true;
  }
}

// Reads the newest turn of each queued session, CF_TURN_CHECKS_AT_ONCE at a time. queue: [{ chat, record }].
// opts.waitIfPaused is awaited and opts.isCancelled asked before each read, and onCheck(text, chat) shows each read.
// Returns { changed, checks }: changed maps each session read to cfTurnChanged's answer.
async function cfCheckNewestTurns(queue, opts, onCheck) {
  const changed = new Map();
  const checks = [];
  let next = 0;
  const reader = async () => {
    for (;;) {
      if (opts.waitIfPaused) await opts.waitIfPaused();
      if ((opts.isCancelled && opts.isCancelled()) || next >= queue.length) return;
      const { chat, record } = queue[next++];
      onCheck(`Checking ${next} of ${queue.length} Cowork sessions for new turns`, chat);
      changed.set(String(chat.id), await cfTurnChanged(chat, record, checks));
    }
  };
  const started = performance.now();
  await Promise.all(Array.from({ length: Math.min(CF_TURN_CHECKS_AT_ONCE, queue.length) }, reader));
  if (queue.length) console.log('[EXPORT] Read the newest turn of', changed.size, 'of', queue.length, 'Cowork sessions in', Math.round(performance.now() - started), 'ms');
  return { changed, checks };
}
