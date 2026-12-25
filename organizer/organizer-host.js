// organizer/organizer-host.js
// Connects the organizer modules shared with the offline library to the extension. standalone/library-host.js has the same names.
// Globals: CF_HOST_MISSING_EXPORT, cfHostChatMenu, cfHostExportFolder, cfHostListAccounts, cfHostReadAccountView,
//          cfHostStoreAccountView, cfHostImportAccount, cfHostExportedChats, cfHostOpenChat, cfHostLoadChat, cfHostMissingExport,
//          cfHostIndexStep, cfHostReadExport, cfHostExportFileUrl, cfHostExportChat, cfHostHelperReady,
//          cfHostRevealExport, cfHostOpenFolderAccess, cfHostCheckExports
// Depends on: background.js (listAccounts, listExports, indexExports, checkExports, readExportFile, helperStatus, revealExport),
//             organizer/viewer.js, organizer/chat-view.js, organizer/chat-actions.js, organizer/run-start.js, organizer/accounts.js,
//             organizer/content-index.js, organizer/content-search.js, lib/folder-access.js, lib/account-view-store.js,
//             lib/chat-markdown.js, lib/export-state.js, lib/storage-keys.js, lib/page-dialog.js (cfPageNotice)
// Notes: docs/notes/organizer/organizer-host.js.md

// A chat of this login with no export file offers Download (cfHostMissingExport)
const CF_HOST_MISSING_EXPORT = { label: 'DOWNLOAD', title: 'Download chat as markdown' };

// The move and remove menu of this login's chats
function cfHostChatMenu(btn, chatId) {
  showChatMenu(btn, chatId);
}

// Export folder on a folder page of this login: the folder export, run in the claude.ai tab
function cfHostExportFolder() {
  startOrganizerFolderExport();
}

// This login's key, every account the background lists with its folders, and the data folder's error, if any.
// A restarted service worker answers without the login, which the last claude.ai page stored.
async function cfHostListAccounts() {
  let answer = null;
  try {
    answer = await chrome.runtime.sendMessage({ action: 'listAccounts', withFolders: true });
  } catch (e) {
    answer = { success: false, error: e.message };
  }
  if (!answer || !answer.success) console.log('[ORGANIZER] Accounts were not listed:', (answer && answer.error) || 'the background answered nothing');
  const listed = answer && answer.success;
  const current = (listed && answer.current) || (await chrome.storage.local.get('activeAccountKey')).activeAccountKey || null;
  return { current, accounts: listed ? answer.accounts || [] : [], folderError: listed ? answer.folderError : null };
}

// The account view each login keeps, shared with the Folders panel and the popup (lib/account-view-store.js)
function cfHostReadAccountView(accountKey) {
  return cfReadAccountView(accountKey);
}

function cfHostStoreAccountView(accountKey, view) {
  return cfStoreAccountView(accountKey, view);
}

// Import from another account opens the import dialog in a claude.ai tab
function cfHostImportAccount() {
  startOrganizerAccountImport();
}

// A choice made in the Folders panel or the popup is shown here too
cfWatchAccountView(() => organizerCurrentKey, (view) => {
  if (view === organizerAccountView) return;
  organizerAccountView = view;
  renderAccountSelect();
  applyOrganizerAccountView();
});

// The files in the data folder's chats folder hold every account's exports. A chat of another account
// has an export there and no record in this browser's storage.
// Returns { prefixes: Set of lowercase id prefixes, exportedAt: Map of chat id to its last export time in ms, owners:
// Map of export file name to the id of the chat recorded with it, listed: true when the chats folder was listed }.
async function cfHostExportedChats() {
  const prefixes = new Set();
  const exportedAt = new Map();
  const owners = new Map();
  let listed = null;
  try {
    listed = await chrome.runtime.sendMessage({ action: 'listExports' });
  } catch (e) {
    listed = { success: false, error: e.message };
  }
  if (listed && listed.success) {
    (listed.files || []).forEach(name => {
      const prefix = exportPrefixOfFilename(name);
      if (prefix) prefixes.add(prefix);
    });
  } else {
    console.log('[ORGANIZER] The export files were not listed:', (listed && listed.error) || 'no answer');
  }
  try {
    const stored = await chrome.storage.local.get(EXPORTED_CHATS_KEY);
    Object.keys(stored[EXPORTED_CHATS_KEY] || {}).forEach(id => prefixes.add(exportIdPrefix(id).toLowerCase()));
    const records = await loadExportRecords();
    Object.entries(records).forEach(([id, record]) => {
      if (record && record.filename) {
        prefixes.add(exportIdPrefix(id).toLowerCase());
        // A file recorded for 2 chats has no known owner
        owners.set(record.filename, owners.has(record.filename) ? null : id);
      }
      const at = Date.parse((record && record.exportedAt) || '');
      if (Number.isFinite(at)) exportedAt.set(id, at);
    });
  } catch (e) {
    console.log('[ORGANIZER] The export records were not read:', e.message);
  }
  return { prefixes, exportedAt, owners, listed: !!(listed && listed.success) };
}

// View offline on a chat with an export shows the chat in this page (organizer/chat-view.js)
function cfHostOpenChat(chatId, title) {
  showChatView(chatId, title);
}

// The chat view's read of a chat's export through the background (organizer/viewer.js)
function cfHostLoadChat(chatId, title) {
  return readChatExport(chatId, title);
}

// Download on a chat with no export: the background exports it. Resolves true once the file is written. A download
// that failed shows its plain words in a notice (organizer/chat-actions.js downloadSingleChat).
async function cfHostMissingExport(btn, chatId, title) {
  btn.disabled = true;
  btn.textContent = 'DOWNLOADING...';
  const res = await downloadSingleChat(chatId, title);
  if (res.success) {
    btn.classList.remove('download-btn');
    btn.textContent = 'VIEW OFFLINE';
    btn.disabled = false;
    return true;
  }
  btn.textContent = 'NOT DOWNLOADED';
  cfPageNotice(res.text, true);
  setTimeout(() => { btn.textContent = CF_HOST_MISSING_EXPORT.label; btn.disabled = false; }, 2000);
  return false;
}

// One time slice of the content search index, run by the background writer (lib/search-build.js)
async function cfHostIndexStep(after) {
  try {
    return await chrome.runtime.sendMessage({ action: 'indexExports', after });
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// One time slice of a search's check of export files for its parts, read by the background writer (lib/search-build.js):
// { success, checked, matched, unread, firstError } or the folder request's failure
async function cfHostCheckExports(names, parts) {
  try {
    return await chrome.runtime.sendMessage({ action: 'checkExports', names, parts });
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// The data folder is read through the background writer, the offscreen document
async function cfHostReadExport(filename) {
  try {
    const res = await chrome.runtime.sendMessage({ action: 'readExportFile', filename });
    if (res && res.success) return res;
    return { success: false, error: (res && res.error) || 'the background answered nothing' };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// The organizer has no path on disk for the data folder: its rows have no file link (standalone/library-host.js has one)
const cfHostExportFileUrl = null;

// Download on a search row of this login's chat with no export: { success } or { success: false, error, text }
function cfHostExportChat(chatId, title) {
  return downloadSingleChat(chatId, title);
}

// True when Claude Folders Helper answers and finds the data folder (lib/helper-host.js helperStatus)
async function cfHostHelperReady() {
  try {
    const status = await chrome.runtime.sendMessage({ action: 'helperStatus' });
    return !!(status && status.ready);
  } catch (e) {
    console.log('[ORGANIZER] The helper state was not read:', e.message);
    return false;
  }
}

// File Explorer at the chat's export, found by its file name, else by the chat's id prefix. Resolves to
// { success } or { success: false, error }.
async function cfHostRevealExport(chatId, filename) {
  try {
    const res = await chrome.runtime.sendMessage({ action: 'revealExport', filename: filename || null, prefix: exportIdPrefix(chatId) });
    return res || { success: false, error: 'the background answered nothing' };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// Runs in the click on the search's folder button. The browser's prompt appears in this tab, and with no stored
// folder its folder picker (lib/folder-access.js). The search then runs again over the exports.
async function cfHostOpenFolderAccess() {
  try {
    let result = await grantFolderAccess();
    const picked = result.permission === 'none';
    if (picked) {
      result = await chooseDataFolder();
      await recordFolderAnswer(result.permission);
    }
    if (!result.granted) return;
    await announceFolderAccess(result.folderName);
    markContentIndexStale();
    if (contentSearchState) runContentSearch(contentSearchState.text);
  } catch (e) {
    if (e.name !== 'AbortError') console.log('[SEARCH] Folder access not allowed:', `${e.name}: ${e.message}`);
  }
}

// A finished sync or import may have written exports
chrome.storage.onChanged.addListener((changes, area) => {
  const state = area === 'local' && changes[RUN_STATE_KEY] && changes[RUN_STATE_KEY].newValue;
  if (state && state.done) markContentIndexStale();
});
