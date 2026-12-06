// lib/first-run.js
// Opens the toolbar popup's data folder setup after the extension is installed.
// Loaded by the background (CF_BACKGROUND_FILES in background.js).
// Globals: cfOpenSetupOnInstall
// Depends on: lib/storage-keys.js (HELP_ON_OPEN_KEY), popup/popup-setup.js
// Notes: docs/notes/lib/first-run.js.md

// Only a new install opens the popup. Chrome opens it only in a focused window, and without one the settings page
// opens on Help, whose Step 1 points to the popup.
async function cfOpenSetupOnInstall(details) {
  if (!details || details.reason !== 'install') return;
  try {
    await chrome.action.openPopup();
    return;
  } catch (e) {
    console.log('[BG] The toolbar popup was not opened after install:', e.message);
  }
  await chrome.storage.local.set({ [HELP_ON_OPEN_KEY]: true });
  await chrome.runtime.openOptionsPage();
}

chrome.runtime.onInstalled.addListener((details) => {
  cfOpenSetupOnInstall(details).catch(e => console.log('[BG] Setup not opened after install:', e.message));
});
