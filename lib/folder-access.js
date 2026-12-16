// lib/folder-access.js
// Chooses the data folder and allows its access during a click in an extension page.
// Loaded by the settings page, the popup, the organizer and the Allow on every visit page. Chrome shows its folder
// prompts only during a click.
// Globals: everyVisitDeclined, recordFolderAnswer, grantFolderAccess, chooseDataFolder, announceFolderAccess,
//          announceFolderPick, reopenForEveryVisit
// Depends on: lib/handle-storage.js (loadFolderHandle, saveFolderHandle), lib/storage-keys.js (EVERY_VISIT_DECLINED_KEY),
//             background.js (folderAccessChanged, folderPicked, reopenForEveryVisit)
// Notes: docs/notes/lib/folder-access.js.md

// true when Chrome's next folder prompt has Allow and Don't Allow only. Chrome shows that prompt after an answer with
// no access, also after a restart, until an Allow (measured in Chromium 153).
async function everyVisitDeclined() {
  const stored = await chrome.storage.local.get(EVERY_VISIT_DECLINED_KEY);
  return stored[EVERY_VISIT_DECLINED_KEY] === true;
}

// The answer to a folder prompt shown in a click. A pick in the toolbar popup shows no prompt and records nothing.
async function recordFolderAnswer(permission) {
  if (permission === 'granted') await chrome.storage.local.remove(EVERY_VISIT_DECLINED_KEY);
  else await chrome.storage.local.set({ [EVERY_VISIT_DECLINED_KEY]: true });
}

// Must run inside a click handler. Once the folder's earlier access has ended, Chrome's prompt offers Allow on every
// visit. declinedBefore: the prompt had Allow and Don't Allow only.
async function grantFolderAccess() {
  const handle = await loadFolderHandle();
  if (!handle) return { granted: false, permission: 'none', folderName: '', declinedBefore: false };
  const declinedBefore = await everyVisitDeclined();
  const permission = await handle.requestPermission({ mode: 'readwrite' });
  await recordFolderAnswer(permission);
  return { granted: permission === 'granted', permission, folderName: handle.name || '', declinedBefore };
}

// Must run inside a click handler. The chosen folder becomes the data folder.
async function chooseDataFolder() {
  const handle = await window.showDirectoryPicker({ mode: 'readwrite', startIn: 'documents' });
  await saveFolderHandle(handle);
  const permission = await handle.queryPermission({ mode: 'readwrite' });
  return { granted: permission === 'granted', permission, folderName: handle.name || '' };
}

// Access allowed: the background logs it, tells the claude.ai tabs to read the state again and writes the offline
// library into the folder.
async function announceFolderAccess(folderName) {
  await chrome.runtime.sendMessage({ action: 'folderAccessChanged', folderName: folderName || '' })
    .catch(e => console.log('[ACCESS] The background was not told about the folder access:', e.message));
}

// A folder picked in the toolbar popup: the background logs it and tells the claude.ai tabs to read the state again.
// The Allow on every visit page opens once the popup has closed (lib/setup-tabs.js), and announces the allowed access.
async function announceFolderPick(folderName) {
  await chrome.runtime.sendMessage({ action: 'folderPicked', folderName: folderName || '' })
    .catch(e => console.log('[ACCESS] The background was not told about the folder pick:', e.message));
}

// After an Allow in the prompt with Allow and Don't Allow only, Chrome offers Allow on every visit once that access has
// ended. The background closes every Claude Folders page, the calling one too, and opens the Allow on every visit page
// (lib/setup-tabs.js). The calling page reads an answer only when that failed.
async function reopenForEveryVisit() {
  const answer = await chrome.runtime.sendMessage({ action: 'reopenForEveryVisit' })
    .catch(e => ({ success: false, error: e.message }));
  return answer || { success: false, error: 'the background answered nothing' };
}
