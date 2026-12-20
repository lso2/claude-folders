// organizer/viewer.js
// Finds and reads a chat's export, and the files saved beside it, through the background's folder writer for the
// organizer's chat view (organizer/chat-view.js).
// Globals: CF_EXPORT_PART_MAX, readChatExport, organizerExportHost, organizerExportActions
// Depends on: lib/export-state.js (loadExportRecord), lib/chat-markdown.js (generateExportFilename, exportIdPrefix),
//             lib/page-dialog.js (cfPageAlert), organizer/chat-actions.js (folderRefusalText), organizer/chat-view.js
//             (reloadChatView), background.js (findExport, readExportFile, readExportPart, listExportParts, helperStatus,
//             revealExport)
// Notes: docs/notes/organizer/viewer.js.md

// A file crosses the extension's 64 MiB message limit as base64, at 4/3 of its size
const CF_EXPORT_PART_MAX = 50000000;

// { markdown, host, file, actions } for the chat view, or { heading, text, action } for the note shown in the chat's
// place. A renamed chat or Cowork session has the file name it had at export, and its file is found by the chat's id
// prefix (lib/folder-ops.js findExportFile). A failure is logged with its reason. For a data folder without access,
// the note says which step allows it.
async function readChatExport(chatId, title) {
  const again = { label: 'Try again', run: reloadChatView };
  const record = await loadExportRecord(chatId);
  let found = null;
  try {
    found = await chrome.runtime.sendMessage({ action: 'findExport', chatId, filename: (record && record.filename) || generateExportFilename(chatId, title) });
  } catch (e) {
    found = { success: false, error: e.message };
  }
  if (!found || !found.success) {
    console.log('[ORGANIZER] The chats folder was not searched for', exportIdPrefix(chatId) + ':', (found && found.error) || 'no answer');
    return { heading: 'Export not opened', text: folderRefusalText(found) || 'This chat\'s export couldn\'t be opened right now. Please try again in a moment.', action: again };
  }
  if (!found.filename) {
    console.log('[ORGANIZER] No file in the chats folder starts with', exportIdPrefix(chatId) + '_');
    return { heading: 'Export not opened', text: 'This chat\'s export isn\'t in your data folder. A sync of the chat\'s account saves it there again.' };
  }
  let res = null;
  try {
    res = await chrome.runtime.sendMessage({ action: 'readExportFile', filename: found.filename });
  } catch (e) {
    res = { success: false, error: e.message };
  }
  if (!res || !res.success) {
    console.log('[ORGANIZER] Export not read:', found.filename, (res && res.error) || 'no answer');
    return { heading: 'Chat not opened', text: 'This chat\'s export can\'t be read right now.', action: again };
  }
  return {
    markdown: res.content, host: organizerExportHost(found.filename), file: { text: `chats/${found.filename}` },
    actions: organizerExportActions(found.filename)
  };
}

// The chat view's reader of chats/<export name>_files (lib/export-page.js cfShowExportPage)
function organizerExportHost(file) {
  const folder = file.replace(/\.md$/i, '') + '_files';
  return {
    folder,
    maxBytes: CF_EXPORT_PART_MAX,
    async readFile(path) {
      let res = null;
      try {
        res = await chrome.runtime.sendMessage({ action: 'readExportPart', folder, path, maxBytes: CF_EXPORT_PART_MAX });
      } catch (e) {
        res = { success: false, code: 'read', error: e.message };
      }
      if (!res || !res.success) {
        console.log('[ORGANIZER] File not read:', path, (res && (res.error || res.code)) || 'no answer');
        return { code: (res && res.code) || 'read', size: res && res.size };
      }
      const binary = atob(res.base64 || '');
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return { blob: new Blob([bytes], { type: res.type || '' }) };
    },
    async listFiles() {
      let res = null;
      try {
        res = await chrome.runtime.sendMessage({ action: 'listExportParts', folder });
      } catch (e) {
        res = { success: false, error: e.message };
      }
      if (!res || !res.success) {
        console.log('[ORGANIZER] Files folder not listed:', (res && (res.error || res.code)) || 'no answer');
        return null;
      }
      return Object.entries(res.files || {}).map(([path, info]) => ({ path, size: info.size }));
    },
    // Claude Folders Helper opens File Explorer at the export, beside its files folder
    async canReveal() {
      const status = await chrome.runtime.sendMessage({ action: 'helperStatus' }).catch(() => null);
      return !!(status && status.ready);
    },
    async reveal() {
      const res = await chrome.runtime.sendMessage({ action: 'revealExport', filename: file, prefix: null }).catch(e => ({ success: false, error: e.message }));
      if (!res || !res.success) console.log('[ORGANIZER] File Explorer not opened:', (res && res.error) || 'no answer');
      return !!(res && res.success);
    }
  };
}

// Show in folder in the chat's title row, when Claude Folders Helper answers and finds the data folder
// (lib/helper-host.js). Clicking it opens File Explorer at the export.
async function organizerExportActions(file) {
  const host = organizerExportHost(file);
  if (!(await host.canReveal())) return [];
  return [{
    label: 'Show in folder', icon: 'folder', title: 'Show the export in File Explorer',
    run: async () => {
      if (!(await host.reveal())) cfPageAlert('File Explorer not opened', 'The folder couldn\'t be opened right now. Please try again in a moment.');
    }
  }];
}
