// content/cf-disk.js
// Sends export files to the background writer. Without folder access, a save stops with a notice of the folder's state.
// Globals: CF_FOLDER_REFUSALS, cfIsFolderRefusal, cfFreeExportName, cfWriteExport, cfSaveExport, cfCheckWriteAccess, cfFolderAccessMessage,
//          cfAccessProblemText, cfPromptFolderAccess, cfReportSave
// Depends on: content/cf-notify.js, content/cf-export-records.js (markChatAsExported), content/cf-reveal.js (cfNotifySaved),
//             lib/long-text.js (cfTextMessages), background.js (saveExport, saveExportInParts, freeExportName, checkWriteAccess)
// Notes: docs/notes/content/cf-disk.js.md

// The refusal codes of a folder check (lib/handle-storage.js cfAccessRefusal)
const CF_FOLDER_REFUSALS = ['no-folder', 'permission', 'unreadable'];

function cfIsFolderRefusal(result) {
  return !!result && CF_FOLDER_REFUSALS.includes(result.code);
}

// The name a chat's export is written to (lib/folder-ops.js freeExportName). Without folder access the built name is
// returned, and the write after it reports the folder's state.
async function cfFreeExportName(chatId, builtName) {
  const res = await chrome.runtime.sendMessage({ action: 'freeExportName', chatId, filename: builtName });
  if (res && res.success) return res.filename;
  if (cfIsFolderRefusal(res)) return builtName;
  throw new Error(`the file name ${builtName} was not checked: ${(res && res.error) || 'the background answered nothing'}`);
}

// One write through the background writer, returning its { success, code, error } as given. A long text goes in parts
// (lib/long-text.js), and the answer to the last one is the write's.
async function cfWriteExport(filename, content) {
  try {
    let res = null;
    for (const message of cfTextMessages(content)) {
      res = await chrome.runtime.sendMessage({ action: message.part ? 'saveExportInParts' : 'saveExport', filename, ...message });
      if (!res || !res.success) break;
    }
    return res || { success: false, code: 'write', error: 'The writer returned no result' };
  } catch (e) {
    return { success: false, code: 'unreachable', error: e.message };
  }
}

// A missing folder or access is reported in a notice. The mark is the conversation's state at export
// (lib/export-state.js), format the one cfSaveExportFiles gave (content/cf-export-files.js), and sourceUpdatedAt the
// conversation's own time in the answer it was exported from.
async function cfSaveExport(filename, content, chatId, mark, format, sourceUpdatedAt) {
  const res = await cfWriteExport(filename, content);
  if (res.success) {
    if (chatId) await markChatAsExported(chatId, { filename, mark, format, sourceUpdatedAt });
    return { saved: true, filename, chatId: chatId || null };
  }
  console.log('[EXPORT]', filename, 'not saved:', res.code, res.error);
  if (cfIsFolderRefusal(res)) {
    cfPromptFolderAccess(res);
    return { saved: false, prompted: true, code: res.code, error: res.error, filename };
  }
  return { saved: false, prompted: false, code: res.code, error: res.error, filename };
}

// ok, or the refusal the writer reported: { code, folderName, permission, error }
async function cfCheckWriteAccess() {
  let res = null;
  try {
    res = await chrome.runtime.sendMessage({ action: 'checkWriteAccess' });
  } catch (e) {
    console.log('[EXPORT] Folder access not read:', e.message);
    return { ok: false, code: 'unreachable', error: e.message };
  }
  if (!res || !res.success) {
    const error = (res && res.error) || 'The writer returned no result';
    console.log('[EXPORT] Folder access not read:', error);
    return { ok: false, code: 'unreachable', error };
  }
  if (res.refusal) {
    const { code, folderName, permission, error } = res.refusal;
    if (code === 'unreadable') console.log('[EXPORT] Folder access not read:', error);
    return { ok: false, code, folderName, permission, error };
  }
  return { ok: true, folderName: res.folderName };
}

// The message for a folder refusal, shared by the notice, the sync bar and the sync result. The browser's reason for a
// folder it could not open goes to the console.
function cfFolderAccessMessage(refusal) {
  if (refusal.code === 'no-folder') return 'Choose a data folder in Claude Folders settings to save your chats.';
  if (refusal.code === 'unreadable') {
    console.log('[EXPORT] The data folder was not opened:', refusal.error);
    return 'Claude Folders can\'t open your data folder right now. You can choose it again in Claude Folders settings.';
  }
  return `Claude Folders needs your permission to save in ${refusal.folderName || 'your data folder'}. Turn on Allow on every visit in the Data folder section of Claude Folders settings.`;
}

// Any folder check that is not ok, in plain words. A check the background did not answer is logged here.
function cfAccessProblemText(access) {
  if (cfIsFolderRefusal(access)) return cfFolderAccessMessage(access);
  console.log('[EXPORT] The data folder was not checked:', access.code, access.error);
  return 'Claude Folders couldn\'t check your data folder just now. Please try again in a moment.';
}

function cfPromptFolderAccess(refusal) {
  cfNotifyAction('access', cfFolderAccessMessage(refusal), []);
}

// A saved file gets a notice that stays until closed, with the file name opening its folder
function cfReportSave(outcome) {
  if (outcome.saved) {
    cfNotifySaved(outcome.filename, outcome.chatId);
  } else if (!outcome.prompted) {
    console.log('[EXPORT] Not saved:', outcome.error || 'the writer returned no reason');
    showNotification('This export wasn\'t saved. Please try again in a moment.', true);
  }
}
