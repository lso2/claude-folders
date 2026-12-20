// every-visit/every-visit.js
// Gets Chrome's Allow on every visit for the data folder on the Allow on every visit page.
// Globals: evEls, CF_EV_HANDOFF_WAIT_MS, evFolderName, evAsking, evHandoffTaken, evTabsRestored, evShowResult,
//          evRestoreTabs, evPromptTexts, evShowButton, evShowNoFolder, evShowDone, evReopen, evShowAnswer, evAsk,
//          evTakeHandoff, evSync, evLoad
// Depends on: lib/handle-storage.js (loadFolderHandle), lib/folder-access.js (grantFolderAccess, everyVisitDeclined,
//             announceFolderAccess, reopenForEveryVisit), popup/popup-setup.js (the everyVisitGo message),
//             lib/setup-tabs.js (restoreSetupTabs, through background.js), background.js (startAutoScrape)
// Notes: docs/notes/every-visit/every-visit.js.md

const evEls = {
  folder: document.getElementById('evFolder'),
  ask: document.getElementById('evAsk'),
  allow: document.getElementById('evAllow'),
  result: document.getElementById('evResult'),
  next: document.getElementById('evNext'),
  sync: document.getElementById('evSync'),
  syncResult: document.getElementById('evSyncResult')
};

// The popup's notice hands over its click within 4 seconds (popup/popup-setup.js). The button appears after this time
// with no hand-over.
const CF_EV_HANDOFF_WAIT_MS = 5000;

let evFolderName = '';
let evAsking = false;
let evHandoffTaken = false;
let evTabsRestored = false;

// A result line, with role alert for an error
function evShowResult(el, text, isError) {
  el.textContent = text;
  el.setAttribute('role', isError ? 'alert' : 'status');
  el.hidden = false;
}

// The Claude Folders tabs closed for the popup's pick open again behind this page (lib/setup-tabs.js)
async function evRestoreTabs() {
  if (evTabsRestored) return;
  evTabsRestored = true;
  await chrome.runtime.sendMessage({ action: 'restoreSetupTabs' })
    .catch(e => console.log('[EVERY VISIT] The closed tabs were not opened again:', e.message));
}

// The texts for Chrome's next prompt. After a prompt that ended with no access, it has Allow and Don't Allow only
// (lib/folder-access.js everyVisitDeclined).
async function evPromptTexts() {
  if (await everyVisitDeclined()) {
    return {
      button: 'Allow access',
      click: 'Chrome\'s prompt has <strong>Allow</strong> and <strong>Don\'t Allow</strong> only after an earlier prompt ended with no access. Click the button and choose <strong>Allow</strong>. The Claude Folders pages are then closed, and this page is opened again with Allow on every visit.',
      handoff: 'In Chrome\'s prompt, choose <strong>Allow</strong>. The Claude Folders pages are then closed, and this page is opened again with Allow on every visit.'
    };
  }
  return {
    button: 'Allow on every visit',
    click: 'Click the button, then choose <strong>Allow on every visit</strong> in Chrome\'s prompt.',
    handoff: 'In Chrome\'s prompt, choose <strong>Allow on every visit</strong>.'
  };
}

// The button is focused, and Enter or Space runs it too
async function evShowButton() {
  const texts = await evPromptTexts();
  evEls.ask.innerHTML = texts.click;
  evEls.ask.hidden = false;
  evEls.allow.textContent = texts.button;
  evEls.allow.hidden = false;
  evEls.allow.focus();
}

function evShowNoFolder() {
  evEls.folder.textContent = 'No data folder.';
  evEls.ask.textContent = 'Choose the data folder from the Claude Folders button in Chrome\'s toolbar.';
  evEls.allow.hidden = true;
}

function evShowDone() {
  evEls.ask.hidden = true;
  evEls.allow.hidden = true;
  evShowResult(evEls.result, `Access allowed. Chats are saved to ${evFolderName}.`, false);
  evEls.next.hidden = false;
}

// The background closes this page with the others and opens a new one (lib/setup-tabs.js cfReopenForEveryVisit). An
// answer here means this page stayed open, and the allowed access with it. The done state shows either way, and a
// failed reopen is logged.
async function evReopen() {
  evEls.ask.hidden = true;
  evEls.allow.hidden = true;
  evShowResult(evEls.result, 'Access allowed. The Claude Folders pages are closed, and this page is opened again with Allow on every visit.', false);
  const answer = await reopenForEveryVisit();
  console.log('[EVERY VISIT] Reopen answer:', JSON.stringify(answer));
  evShowDone();
  if (!answer.success) console.log('[EVERY VISIT] The Claude Folders pages were not closed:', answer.error);
  await announceFolderAccess(evFolderName);
  await evRestoreTabs();
}

// Chrome's answer. An Allow in the prompt with Allow and Don't Allow only leads to the every-visit prompt once that
// access has ended (measured in Chromium 153).
async function evShowAnswer(result) {
  if (result.granted && result.declinedBefore) {
    await evReopen();
    return;
  }
  if (result.granted) {
    evShowDone();
    await announceFolderAccess(evFolderName);
  } else {
    await evShowButton();
    evShowResult(evEls.result, 'Not allowed.', true);
  }
  await evRestoreTabs();
}

// Runs in a click on this page, or on the popup's message, which carries the popup's click
async function evAsk() {
  if (evAsking) return;
  evAsking = true;
  try {
    console.log('[EVERY VISIT] Asking Chrome: clicked', navigator.userActivation.isActive);
    const result = await grantFolderAccess();
    console.log('[EVERY VISIT] Chrome answered', result.permission, 'after a declined prompt:', result.declinedBefore);
    if (result.permission === 'none') {
      evShowNoFolder();
      return;
    }
    evFolderName = result.folderName || '(no name)';
    evEls.folder.textContent = `Data folder: ${evFolderName}`;
    await evShowAnswer(result);
  } catch (e) {
    console.log('[EVERY VISIT] Folder access was not allowed:', e.name, e.message);
    await evShowButton();
    evShowResult(evEls.result, `Folder access couldn't be allowed right now. Click ${evEls.allow.textContent} to try again.`, true);
  } finally {
    evAsking = false;
  }
}

// The page shows its own tab first: Chrome's prompt appears on the tab in front
async function evTakeHandoff() {
  const tab = await chrome.tabs.getCurrent();
  await chrome.tabs.update(tab.id, { active: true });
  evEls.ask.innerHTML = (await evPromptTexts()).handoff;
  evEls.ask.hidden = false;
  await evAsk();
}

// A start the background did not take is logged with its reason
async function evSync() {
  const answer = await chrome.runtime.sendMessage({ action: 'startAutoScrape' })
    .catch(e => ({ success: false, error: e.message }));
  if (answer && answer.success) {
    evShowResult(evEls.syncResult, 'The sync started in a claude.ai tab. The progress bar there and the popup show its progress.', false);
    return;
  }
  console.log('[EVERY VISIT] The sync was not started:', (answer && answer.error) || 'no answer');
  evShowResult(evEls.syncResult, 'The sync couldn\'t start right now. Please try again in a moment.', true);
}

// The page opened by the popup's notice waits for its message. Opened any other way, it shows its button on load.
// Access allowed at load: after a pick in a tab while Allow on every visit is on for another folder, the new folder's
// access is kept too (measured in Chromium 153). The access is announced, and the tabs closed for this page open again.
async function evLoad() {
  let handle = null;
  try {
    handle = await loadFolderHandle();
  } catch (e) {
    console.log('[EVERY VISIT] The data folder was not read:', e.name, e.message);
    evEls.folder.textContent = 'Your data folder couldn\'t be read right now. Reload this page to try again.';
    return;
  }
  if (!handle) {
    if (!evHandoffTaken) evShowNoFolder();
    return;
  }
  evFolderName = handle.name || '(no name)';
  evEls.folder.textContent = `Data folder: ${evFolderName}`;
  if (evHandoffTaken) return;
  let permission = 'prompt';
  try {
    permission = await handle.queryPermission({ mode: 'readwrite' });
  } catch (e) {
    // A stored folder that cannot be read is asked for again with the page's button
    console.log('[EVERY VISIT] Access not read at load:', e.name, e.message);
  }
  console.log('[EVERY VISIT] Access at load:', permission);
  if (evHandoffTaken) return;
  if (permission === 'granted') {
    evShowDone();
    await announceFolderAccess(evFolderName);
    await evRestoreTabs();
    return;
  }
  if (!new URLSearchParams(location.search).has('handoff')) {
    await evShowButton();
    return;
  }
  evEls.ask.innerHTML = (await evPromptTexts()).handoff;
  setTimeout(() => { if (!evHandoffTaken) evShowButton(); }, CF_EV_HANDOFF_WAIT_MS);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.action !== 'everyVisitGo') return;
  sendResponse({ received: true });
  if (evHandoffTaken) return;
  evHandoffTaken = true;
  evTakeHandoff().catch(e => console.log('[EVERY VISIT] The popup\'s hand-over failed:', e.message));
});
evEls.allow.addEventListener('click', () => { evAsk(); });
evEls.sync.addEventListener('click', () => { evSync(); });
evLoad();
