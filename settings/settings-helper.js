// settings/settings-helper.js
// The settings page's Claude Folders Helper section: whether the helper answers and finds the data folder.
// Globals: CF_HOST_FORBIDDEN, CF_HOST_NOT_FOUND, renderHelperSection
// Depends on: lib/helper-host.js (the helperStatus answer)
// Notes: docs/notes/settings/settings-helper.js.md

// Chrome's runtime.lastError texts for a helper whose host manifest does not list this extension, and for a helper
// that is not registered at all
const CF_HOST_FORBIDDEN = 'Access to the specified native messaging host is forbidden.';
const CF_HOST_NOT_FOUND = 'Specified native messaging host not found.';

// fresh asks the helper again and skips the background's one-minute reuse of a ready answer. The section shows plain
// states, and the browser's or the background's own text goes to the console.
async function renderHelperSection(fresh) {
  const status = document.getElementById('helperStatus');
  const hint = document.getElementById('helperHint');
  hint.hidden = true;
  status.textContent = 'Checking the helper...';
  let answer = null;
  try {
    answer = await chrome.runtime.sendMessage({ action: 'helperStatus', fresh: !!fresh });
  } catch (e) {
    console.log('[SETTINGS] The helper state was not read:', e.message);
  }
  if (!answer) {
    status.textContent = 'Not available right now. Click Check again in a moment.';
    return;
  }
  if (answer.ready) {
    status.textContent = `Installed, version ${answer.version}. It finds the data folder "${answer.folderName}". Saved file names and Show in folder open File Explorer.`;
    return;
  }
  if (answer.installed) {
    status.textContent = `Installed, version ${answer.version}. It found no folder named "${answer.folderName}" among the folders this browser granted to Claude Folders.`;
    return;
  }
  if (answer.installed === null) {
    console.log('[SETTINGS] The helper was not asked:', answer.error);
    status.textContent = answer.noFolder
      ? 'Not checked yet. The helper is checked once a data folder is chosen.'
      : 'Not available right now. Click Check again in a moment.';
    return;
  }
  console.log('[SETTINGS] The helper did not answer:', answer.error);
  if (answer.error === CF_HOST_FORBIDDEN) {
    status.textContent = 'Installed, but not set up for this copy of Claude Folders.';
    hint.textContent = 'Running the helper setup again sets it up for this copy.';
  } else if (answer.error === CF_HOST_NOT_FOUND) {
    status.textContent = 'Not installed.';
    hint.textContent = 'The helper setup from the GitHub releases page installs it on Windows. Without it, saved file names are plain text and an exported chat shows Export.';
  } else {
    status.textContent = 'Not available right now. Click Check again in a moment.';
    return;
  }
  hint.hidden = false;
}
