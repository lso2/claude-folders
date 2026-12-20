// settings/settings-about.js
// The About tab's version section: the extension's version, its background's build and the last reload the
// update check started, with the version under the page title and in the footer.
// Globals: settingsAboutItem, renderAboutSection
// Depends on: lib/build-reload.js (CF_BUILD_RELOAD_KEY), settings/settings-format.js
// Notes: docs/notes/settings/settings-about.js.md

function settingsAboutItem(list, term, value) {
  const dt = document.createElement('dt');
  dt.textContent = term;
  const dd = document.createElement('dd');
  dd.textContent = value;
  list.append(dt, dd);
}

// A value that was not read shows "Not available right now", and its reason goes to the console
async function renderAboutSection() {
  const version = chrome.runtime.getManifest().version;
  document.getElementById('aboutLine').textContent = `Version ${version}`;
  document.getElementById('footerName').textContent = `Claude Folders v${version}`;
  let build = 'Not available right now';
  try {
    const answer = await chrome.runtime.sendMessage({ action: 'backgroundBuild' });
    if (answer && answer.build) build = answer.build;
    else console.log('[SETTINGS] The build number was not read:', (answer && answer.error) || 'no answer');
  } catch (e) {
    console.log('[SETTINGS] The build number was not read:', e.message);
  }
  let reload = 'none recorded';
  try {
    const stored = await chrome.storage.local.get(CF_BUILD_RELOAD_KEY);
    const last = stored[CF_BUILD_RELOAD_KEY];
    if (last) reload = `${settingsTime(last.at)}, ${last.by} ${last.pair}`;
  } catch (e) {
    console.log('[SETTINGS] The last update reload was not read:', e.message);
    reload = 'Not available right now';
  }
  const list = document.getElementById('aboutList');
  list.replaceChildren();
  settingsAboutItem(list, 'Extension version', version);
  settingsAboutItem(list, 'Background build', build);
  settingsAboutItem(list, 'Extension ID', chrome.runtime.id);
  settingsAboutItem(list, 'Last update reload', reload);
}
