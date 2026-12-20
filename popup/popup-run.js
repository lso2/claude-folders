// popup/popup-run.js
// Starts the sync from the popup's Sync button and shows the run's progress and result in the popup.
// Globals: POPUP_RUN_FRESH_MS, popupRunWatching, setPopupSyncBusy, renderPopupRun, renderLastSync, startPopupSync
// Depends on: lib/storage-keys.js (RUN_STATE_KEY), lib/run-failures.js (cfRenderRunLines), popup/popup.js (loadData), background.js (startAutoScrape)
// Notes: docs/notes/popup/popup-run.js.md

// An unfinished run record younger than this is shown as running when the popup opens
const POPUP_RUN_FRESH_MS = 2 * 60 * 1000;
// True while the pane follows a run: one started here, or one running in a claude.ai tab while the popup is open
let popupRunWatching = false;

// Sync in the footer and the sync icon in the header are disabled while a run is followed here
function setPopupSyncBusy(busy) {
  ['syncBtn', 'popupSyncBtn'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.disabled = busy;
  });
}

// state: the run record content/cf-run-state.js stores, or null while the start is being sent. notStarted marks the
// record startPopupSync draws when the start message failed.
function renderPopupRun(state, startingText) {
  const pane = document.getElementById('runPane');
  const title = document.getElementById('runPaneTitle');
  const text = document.getElementById('runPaneText');
  const list = document.getElementById('runPaneLines');
  pane.classList.remove('hidden');
  list.innerHTML = '';
  if (!state) {
    title.textContent = 'Sync';
    text.textContent = startingText;
    return;
  }
  const kind = { export: 'Export', import: 'Import' }[state.run] || 'Sync';
  if (!state.done) {
    title.textContent = `${kind} running in the claude.ai tab`;
    text.textContent = state.text;
    return;
  }
  title.textContent = state.notStarted ? `${kind} did not start` : state.error ? `${kind} did not finish` : `${kind} finished`;
  text.textContent = state.error || '';
  cfRenderRunLines(list, state.lines, state.failures, state.sublines);
}

function renderLastSync(state) {
  const el = document.getElementById('lastSyncText');
  if (!el) return;
  el.textContent = state && state.run === 'sync' && state.done && !state.error ? `Last sync ${new Date(state.at).toLocaleString()}` : '';
}

// The sync runs in a claude.ai tab (lib/claude-tab.js). Its record arrives through storage.onChanged below.
// force: every page of the conversation list is read and every export is written again. A failed start is logged
// with its reason, and the pane shows plain words.
async function startPopupSync(force) {
  setPopupSyncBusy(true);
  popupRunWatching = true;
  renderPopupRun(null, force ? 'Starting the forced resync in the claude.ai tab...' : 'Starting the sync in the claude.ai tab...');
  let answer = null;
  try {
    answer = await chrome.runtime.sendMessage({ action: 'startAutoScrape', force: force === true });
  } catch (e) {
    answer = { success: false, error: e.message };
  }
  if (!answer || !answer.success) {
    popupRunWatching = false;
    setPopupSyncBusy(false);
    console.log('[POPUP] The sync was not started:', (answer && answer.error) || 'no answer');
    renderPopupRun({ run: 'sync', done: true, notStarted: true, lines: [], error: 'The sync couldn\'t start right now. Please try again in a moment.' });
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[RUN_STATE_KEY] || !changes[RUN_STATE_KEY].newValue) return;
  const state = changes[RUN_STATE_KEY].newValue;
  if (!popupRunWatching && state.done) {
    renderLastSync(state);
    return;
  }
  popupRunWatching = !state.done;
  setPopupSyncBusy(!state.done);
  renderPopupRun(state);
  if (state.done) {
    renderLastSync(state);
    loadData().then(renderPopupSyncIcon);
  }
});

document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('syncBtn')?.addEventListener('click', () => startPopupSync(false));
  document.getElementById('runPaneClose')?.addEventListener('click', () => document.getElementById('runPane').classList.add('hidden'));
  const state = (await chrome.storage.local.get(RUN_STATE_KEY))[RUN_STATE_KEY] || null;
  renderLastSync(state);
  if (state && !state.done && Date.now() - state.at < POPUP_RUN_FRESH_MS) {
    popupRunWatching = true;
    setPopupSyncBusy(true);
    renderPopupRun(state);
  }
});
