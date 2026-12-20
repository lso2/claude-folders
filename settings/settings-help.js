// settings/settings-help.js
// Reads the Help tab's content from settings/help.html, runs its buttons and fills its status lines.
// Globals: helpLoaded, loadHelpContent, helpScrollTo, runHelpAction, helpShowResult, renderHelpStatus
// Depends on: settings/settings-tabs.js (showSettingsTab), settings/settings-chips.js (filterSettingsSections), settings/settings-transfer.js (exportSettingsFile),
//             settings/settings-format.js (settingsTime, settingsShowResult), lib/storage-keys.js (RUN_STATE_KEY,
//             AUTO_SYNC_KEY, AUTO_SYNC_DEFAULT), lib/folder-state.js (cfReadWriterState, cfDescribeWriter),
//             background.js (startAutoScrape, openImportDialog, openOrganizer), settings/settings-auto-sync.js (autoSyncLabel),
//             settings/settings-folder.js (runFolderAllow, folderButtonsFor), settings/settings-chips.js (renderSettingsChips),
//             lib/folder-access.js (everyVisitDeclined)
// Notes: docs/notes/settings/help.html.md

let helpLoaded = false;

// help.html is a file of this extension, read once into the Help tab. A failed read is logged, and the tab asks for a
// reload. Its status lines fill in after the content, and a failure there leaves the content in place.
async function loadHelpContent() {
  if (helpLoaded) return;
  const panel = document.getElementById('helpContent');
  try {
    const res = await fetch('help.html');
    if (!res.ok) throw new Error(`help.html returned ${res.status}`);
    panel.innerHTML = await res.text();
  } catch (e) {
    console.log('[SETTINGS] The help was not read:', e.message);
    panel.textContent = 'The help couldn\'t be shown right now. Reload this page to try again.';
    return;
  }
  helpLoaded = true;
  // The chips of the Help tab are drawn again once its sections are in the page (settings/settings-chips.js)
  if (document.querySelector('.settings-tab.active')?.dataset.tab === 'help') renderSettingsChips('help');
  await renderHelpStatus().catch(e => console.log('[SETTINGS] The help status lines were not filled:', e.message));
}

// A chip filter showing one section is cleared first, and the target is then in the page (settings/settings-chips.js).
// The page jumps to it with no scroll animation.
function helpScrollTo(id) {
  filterSettingsSections(null);
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ block: 'start' });
}

function helpShowResult(id, text, isError) {
  const el = document.getElementById(id);
  if (el) settingsShowResult(el, text, isError);
}

async function runHelpAction(btn) {
  const action = btn.dataset.helpAction;
  try {
    if (action === 'jump') helpScrollTo(btn.dataset.target);
    if (action === 'tab') {
      showSettingsTab(btn.dataset.tab);
      helpScrollTo(btn.dataset.target);
    }
    // The Data folder section's own step, run inside this click for Chrome's prompt
    if (action === 'allow') {
      const outcome = await runFolderAllow();
      if (outcome) helpShowResult('helpFolderResult', outcome.text, !outcome.ok);
      await renderHelpStatus();
    }
    if (action === 'claude') await chrome.tabs.create({ url: 'https://claude.ai/new' });
    if (action === 'organizer') await chrome.runtime.sendMessage({ action: 'openOrganizer' });
    if (action === 'export-settings') await exportSettingsFile();
    // A start or an opening that failed is logged with its reason, and the result line asks for another try
    if (action === 'sync') {
      const answer = await chrome.runtime.sendMessage({ action: 'startAutoScrape' }).catch(e => ({ success: false, error: e.message }));
      if (answer && answer.success) {
        helpShowResult('helpSyncResult', 'The sync started in a claude.ai tab. The progress bar there and the popup show its progress.', false);
      } else {
        console.log('[SETTINGS] The sync was not started:', (answer && answer.error) || 'no answer');
        helpShowResult('helpSyncResult', 'The sync couldn\'t start right now. Please try again in a moment.', true);
      }
    }
    if (action === 'import-dialog') {
      const answer = await chrome.runtime.sendMessage({ action: 'openImportDialog', accountKey: null }).catch(e => ({ success: false, error: e.message }));
      if (!answer || !answer.success) {
        console.log('[SETTINGS] The import dialog was not opened:', (answer && answer.error) || 'no answer');
        helpShowResult('helpImportResult', 'The import couldn\'t open right now. Please try again in a moment.', true);
      }
    }
  } catch (e) {
    console.log('[SETTINGS] Help button', action, 'failed:', e.message);
  }
}

// Each status line reads the state it names: the folder writer, the last run record and the automatic sync setting.
// A folder check with no answer is not called done or not done.
async function renderHelpStatus() {
  if (!helpLoaded) return;
  const folder = document.getElementById('helpFolderStatus');
  const sync = document.getElementById('helpSyncStatus');
  const auto = document.getElementById('helpAutoStatus');
  const view = cfDescribeWriter(await cfReadWriterState());
  folder.textContent = (view.state === 'granted' ? 'Done. ' : view.state === 'unreachable' ? '' : 'Not done. ') + view.text;
  folder.classList.toggle('done', view.state === 'granted');
  const allow = document.querySelector('#helpContent [data-help-action="allow"]');
  const buttons = folderButtonsFor(view, await everyVisitDeclined());
  allow.hidden = !buttons.allow;
  allow.textContent = buttons.allowText;

  const stored = await chrome.storage.local.get([RUN_STATE_KEY, AUTO_SYNC_KEY]);
  const run = stored[RUN_STATE_KEY];
  if (run && run.run === 'sync' && !run.done) sync.textContent = `A sync is running: ${run.text}`;
  else if (run && run.run === 'sync' && !run.error) sync.textContent = `Done: the last sync finished ${settingsTime(run.at)}.`;
  // A stored run's error is a plain sentence (content/cf-sync.js)
  else if (run && run.run === 'sync') sync.textContent = run.error;
  else sync.textContent = 'No sync is recorded in this browser yet.';
  sync.classList.toggle('done', !!(run && run.run === 'sync' && run.done && !run.error));

  const setting = { ...AUTO_SYNC_DEFAULT, ...(stored[AUTO_SYNC_KEY] || {}) };
  auto.textContent = setting.enabled ? `On: every ${autoSyncLabel(setting.minutes)}.` : 'Off.';
  auto.classList.toggle('done', !!setting.enabled);
}

document.getElementById('helpContent').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-help-action]');
  if (btn) runHelpAction(btn);
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes[RUN_STATE_KEY] || changes[AUTO_SYNC_KEY])) renderHelpStatus();
});
chrome.runtime.onMessage.addListener((message) => {
  if (message.action === 'folderAccessChanged') renderHelpStatus();
});
loadHelpContent();
