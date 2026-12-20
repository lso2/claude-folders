// popup/popup-setup.js
// Runs the popup's part of the data folder setup: the folder pick, and Allow on every visit once the access has ended.
// Globals: CF_HANDOFF_LIMIT_MS, cfPrepareSetupPopup, cfChooseFolderInPopup, cfHandOffToEveryVisitPage, cfShowAccessNotice
// Depends on: lib/folder-access.js (chooseDataFolder, announceFolderPick, everyVisitDeclined),
//             lib/folder-picker.js (cfFolderPickerAvailable, cfPickerFlagAvailable, CF_PICKER_MISSING, CF_PICKER_FLAG_HINT),
//             lib/page-dialog.js (cfPageAlert),
//             lib/handle-storage.js (checkFolderAccess), lib/setup-tabs.js (CF_SETUP_POPUP_PORT, through background.js),
//             every-visit/every-visit.js (everyVisitGo)
// Notes: docs/notes/popup/popup-setup.js.md

// Chrome counts a page as clicked for about 5 seconds after a click (measured in Chromium 153). The every-visit page
// has to take the popup's message within that time.
const CF_HANDOFF_LIMIT_MS = 4000;

// The setup screen clears the Claude Folders tabs before the pick (lib/setup-tabs.js). The port tells the background
// when this popup closes.
async function cfPrepareSetupPopup() {
  chrome.runtime.connect({ name: 'cfSetupPopup' });
  const win = await chrome.windows.getCurrent();
  const answer = await chrome.runtime.sendMessage({ action: 'prepareSetupPopup', windowId: win.id })
    .catch(e => ({ success: false, error: e.message }));
  if (!answer || !answer.success) console.log('[POPUP] Claude Folders tabs not cleared for the pick:', answer && answer.error);
}

// Step 1: the pick runs in this click. The new folder's access is on while this popup is open, and Chrome offers Allow
// on every visit only once that access has ended. The popup closes, and the background opens step 2.
async function cfChooseFolderInPopup() {
  if (!cfFolderPickerAvailable()) {
    cfPageAlert('Data folder not chosen', CF_PICKER_MISSING + (cfPickerFlagAvailable() ? ' ' + CF_PICKER_FLAG_HINT : ''));
    return;
  }
  let result;
  try {
    result = await chooseDataFolder();
  } catch (error) {
    // A canceled folder dialog shows nothing
    if (error.name !== 'AbortError') {
      console.log('[POPUP] The data folder was not chosen:', error.name, error.message);
      cfPageAlert('Data folder not chosen', 'The folder couldn\'t be chosen right now. Please try again.');
    }
    return;
  }
  console.log('[POPUP] Picked', result.folderName);
  await announceFolderPick(result.folderName);
  window.close();
}

// For access that has already ended: the every-visit page opens behind the popup and takes this popup's click in a
// message, and Chrome's prompt shows on the page with no click there. Without the page's answer in time, the page is
// shown with its button.
async function cfHandOffToEveryVisitPage() {
  const tab = await chrome.tabs.create({ url: chrome.runtime.getURL('every-visit/index.html?handoff=1'), active: false });
  const started = Date.now();
  while (Date.now() - started < CF_HANDOFF_LIMIT_MS) {
    const answer = await chrome.tabs.sendMessage(tab.id, { action: 'everyVisitGo' }).catch(() => null);
    if (answer && answer.received) return true;
    await new Promise(r => setTimeout(r, 50));
  }
  console.log('[POPUP] The every-visit page did not answer within', CF_HANDOFF_LIMIT_MS, 'ms');
  await chrome.tabs.update(tab.id, { active: true }).catch(e => console.log('[POPUP] Every-visit page not shown:', e.message));
  return false;
}

// The main screen's notice while Chrome's access to the data folder has ended. After a prompt that ended with no
// access, Chrome's next prompt has Allow and Don't Allow only (lib/folder-access.js everyVisitDeclined).
async function cfShowAccessNotice() {
  const access = await checkFolderAccess();
  if (!access.hasHandle || access.error || access.permission === 'granted') return;
  const notice = document.getElementById('popupAccessNotice');
  document.getElementById('popupAccessText').textContent =
    `Chrome's access to the data folder ${access.folderName || '(no name)'} ended. Chats are not saved there until it is allowed again.`;
  if (await everyVisitDeclined()) document.getElementById('popupAccessAllow').textContent = 'Allow access';
  notice.hidden = false;
  document.getElementById('popupAccessAllow').addEventListener('click', async () => {
    await cfHandOffToEveryVisitPage();
    window.close();
  });
}
