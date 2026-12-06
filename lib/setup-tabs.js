// lib/setup-tabs.js
// Closes the Claude Folders tabs for the toolbar popup's data folder pick and for Allow on every visit.
// Loaded by the background (CF_BACKGROUND_FILES in background.js).
// Globals: CF_SETUP_POPUP_PORT, cfSetupState, cfExtensionTabs, cfKeepWindowsOpen, cfCloseExtensionTabs, cfClearTabsForSetup,
//          cfReopenForEveryVisit, cfRestoreSetupTabs
// Depends on: lib/storage-keys.js (SETUP_CLOSED_TABS_KEY), popup/popup-setup.js (the port and the prepareSetupPopup
//             message), every-visit/every-visit.js (the restoreSetupTabs message), lib/every-visit.js (cfOpenEveryVisitPage),
//             lib/folder-access.js (the reopenForEveryVisit message)
// Notes: docs/notes/lib/setup-tabs.js.md

// The setup screen of the popup holds a port of this name. With a Claude Folders tab open during the popup's pick, the
// pick's access is not ended when the popup closes, and the Allow on every visit page's request is answered with no
// prompt (measured in Chromium 153). The tabs are closed before the pick.
const CF_SETUP_POPUP_PORT = 'cfSetupPopup';

// reopening: the popup closed with its window's active tab and is opened again. picked: the popup's pick is done. The
// Allow on every visit page opens once that popup has closed, and it opens the closed tabs again after Chrome's answer.
const cfSetupState = { reopening: false, picked: false };

// The open tabs that show a Claude Folders page. The toolbar popup and the offscreen document are no tabs.
async function cfExtensionTabs() {
  const base = chrome.runtime.getURL('');
  return (await chrome.tabs.query({})).filter(tab => String(tab.url || tab.pendingUrl || '').startsWith(base));
}

// A window left with no tab closes, and the browser closes with its last window. Such a window is given a new tab page first.
async function cfKeepWindowsOpen(closing) {
  const counts = new Map();
  for (const tab of await chrome.tabs.query({})) counts.set(tab.windowId, (counts.get(tab.windowId) || 0) + 1);
  closing.forEach(tab => counts.set(tab.windowId, counts.get(tab.windowId) - 1));
  for (const [windowId, left] of counts) {
    if (left === 0) await chrome.tabs.create({ windowId, active: false });
  }
}

// Closes every Claude Folders tab and adds their places to the stored list. The Allow on every visit page and
// access-end.html are left out of the list: the background opens the first when it is due, and the second is closed
// by the background once loaded.
async function cfCloseExtensionTabs() {
  const tabs = await cfExtensionTabs();
  if (!tabs.length) return 0;
  const notKept = [chrome.runtime.getURL('every-visit/'), chrome.runtime.getURL('access-end.html')];
  const stored = (await chrome.storage.session.get(SETUP_CLOSED_TABS_KEY))[SETUP_CLOSED_TABS_KEY] || [];
  const places = tabs.map(tab => ({ url: tab.url || tab.pendingUrl, windowId: tab.windowId, index: tab.index }))
    .filter(place => !notKept.some(start => String(place.url).startsWith(start)));
  await chrome.storage.session.set({ [SETUP_CLOSED_TABS_KEY]: stored.concat(places) });
  await cfKeepWindowsOpen(tabs);
  await Promise.all(tabs.map(tab => chrome.tabs.remove(tab.id).catch(e => console.log('[SETUP] Tab not closed:', tab.url, e.message))));
  return tabs.length;
}

// Before the popup's pick. The popup closes along with its window's active tab, and it is opened again in that window.
async function cfClearTabsForSetup(windowId) {
  const tabs = await cfExtensionTabs();
  if (!tabs.length) return { success: true, closed: 0, reopened: false };
  const activeHere = tabs.some(tab => tab.windowId === windowId && tab.active);
  cfSetupState.reopening = activeHere;
  await cfCloseExtensionTabs();
  let reopened = false;
  if (activeHere) {
    try {
      await chrome.action.openPopup({ windowId });
      reopened = true;
    } catch (e) {
      console.log('[SETUP] The popup was not opened again:', e.message);
    }
    cfSetupState.reopening = false;
  }
  console.log('[SETUP] Closed', tabs.length, 'Claude Folders tabs for the folder pick');
  return { success: true, closed: tabs.length, reopened };
}

// After an Allow in Chrome's prompt with Allow and Don't Allow only (lib/folder-access.js reopenForEveryVisit). Closing
// every Claude Folders tab ends that access, and Chrome's prompt on the Allow on every visit page then has Allow on
// every visit.
async function cfReopenForEveryVisit() {
  const closed = await cfCloseExtensionTabs();
  console.log('[SETUP] Closed', closed, 'Claude Folders tabs for Allow on every visit');
  await cfOpenEveryVisitPage();
  return { success: true, closed };
}

// Opens the closed tabs again behind the current tab, at their places. A tab whose window closed opens in the current window.
async function cfRestoreSetupTabs() {
  const places = (await chrome.storage.session.get(SETUP_CLOSED_TABS_KEY))[SETUP_CLOSED_TABS_KEY] || [];
  await chrome.storage.session.remove(SETUP_CLOSED_TABS_KEY);
  for (const place of places) {
    const tab = await chrome.tabs.create({ url: place.url, windowId: place.windowId, index: place.index, active: false }).catch(() => null);
    if (!tab) await chrome.tabs.create({ url: place.url, active: false }).catch(e => console.log('[SETUP] Tab not opened again:', place.url, e.message));
  }
  return { success: true, opened: places.length };
}

// The setup popup closing with its pick opens step 2. Closing with no pick opens the closed tabs again, and closing
// for its own reopening does neither.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== CF_SETUP_POPUP_PORT) return;
  cfSetupState.picked = false;
  port.onDisconnect.addListener(() => {
    if (cfSetupState.reopening) return;
    if (cfSetupState.picked) {
      cfOpenEveryVisitPage().catch(e => console.log('[SETUP] The Allow on every visit page did not open:', e.message));
      return;
    }
    cfRestoreSetupTabs().catch(e => console.log('[SETUP] Closed tabs not opened again:', e.message));
  });
});
