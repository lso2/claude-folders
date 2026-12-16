// lib/every-visit.js
// Opens the Allow on every visit page once Chrome's access to the data folder has ended.
// Loaded by the background (CF_BACKGROUND_FILES in background.js).
// Globals: cfFolderAccessNow, cfEndFolderAccess, cfOpenEveryVisitPage, cfEveryVisitAfterUpdate
// Depends on: lib/folder-worker.js (askFolderWorker), access-end.html, every-visit/index.html,
//             lib/setup-tabs.js (calls cfOpenEveryVisitPage once the toolbar popup closed with its pick)
// Notes: docs/notes/lib/every-visit.js.md

// The folder writer's state of the stored folder: { success, hasHandle, permission, ... }
async function cfFolderAccessNow() {
  return askFolderWorker({ action: 'folderCheckAccess' }, { success: false });
}

// Chrome ends a pick's access when the last Claude Folders tab closes. The script-free access-end.html is opened
// behind the current tab and closed once loaded.
async function cfEndFolderAccess() {
  const tab = await chrome.tabs.create({ url: chrome.runtime.getURL('access-end.html'), active: false });
  for (let i = 0; i < 50; i++) {
    const now = await chrome.tabs.get(tab.id).catch(() => null);
    if (!now || now.status === 'complete') break;
    await new Promise(r => setTimeout(r, 50));
  }
  await chrome.tabs.remove(tab.id).catch(e => console.log('[ACCESS] access-end.html not closed:', e.message));
}

// Chrome offers Allow on every visit only for access that has ended, and the access is not ended while a Claude Folders
// tab is open. The access is read first and ended when it is still on.
async function cfOpenEveryVisitPage() {
  let folder = await cfFolderAccessNow();
  if (folder.success && folder.permission === 'granted') {
    await cfEndFolderAccess();
    folder = await cfFolderAccessNow();
  }
  console.log('[ACCESS] Access before the Allow on every visit page:', folder.permission || folder.error);
  await chrome.tabs.create({ url: chrome.runtime.getURL('every-visit/index.html') });
}

// An update or a reload of the extension closes its pages. Access without Allow on every visit ends with them.
async function cfEveryVisitAfterUpdate(details) {
  if (!details || details.reason !== 'update') return;
  const folder = await cfFolderAccessNow();
  if (!folder.success || !folder.hasHandle || folder.permission !== 'prompt') return;
  await chrome.tabs.create({ url: chrome.runtime.getURL('every-visit/index.html') });
  console.log('[ACCESS] Access to the data folder ended with the update, and the Allow on every visit page opened');
}

chrome.runtime.onInstalled.addListener((details) => {
  cfEveryVisitAfterUpdate(details).catch(e => console.log('[ACCESS] Access not checked after the update:', e.message));
});
