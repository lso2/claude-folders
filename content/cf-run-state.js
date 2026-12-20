// content/cf-run-state.js
// Records the progress and the result of this tab's sync or export run for the popup and the organizer.
// Globals: CF_RUN_WRITE_MS, cfRunState, cfRunStateTimer, cfWriteRunState, cfRunStart, cfRunProgress, cfRunFinish
// Depends on: lib/storage-keys.js (RUN_STATE_KEY)
// Notes: docs/notes/content/cf-run-state.js.md

// Progress is stored at most this often. The start and the result are stored immediately.
const CF_RUN_WRITE_MS = 300;
let cfRunState = null;
let cfRunStateTimer = null;

function cfWriteRunState() {
  clearTimeout(cfRunStateTimer);
  cfRunStateTimer = null;
  if (!cfRunState) return;
  chrome.storage.local.set({ [RUN_STATE_KEY]: { ...cfRunState, at: Date.now() } })
    .catch(e => console.log('[RUN] The run state was not stored:', e.message));
}

// run: 'sync', 'export' or 'import' (content/cf-import-controls.js)
function cfRunStart(run, text) {
  cfRunState = { run, text, done: false, lines: [], files: [], error: null, startedAt: Date.now() };
  cfWriteRunState();
}

function cfRunProgress(text) {
  if (!cfRunState || cfRunState.done) return;
  cfRunState.text = text;
  if (!cfRunStateTimer) cfRunStateTimer = setTimeout(cfWriteRunState, CF_RUN_WRITE_MS);
}

// lines: the result as sentences. files: the export files this run wrote. error: why the run stopped.
// failures: the chats that did not produce a file, [{ id, title, url, reason }] (lib/run-failures.js).
// sublines: the sub-items under a line, keyed by the line's text (content/cf-sync-summary.js).
function cfRunFinish(lines, files, error, failures, sublines) {
  if (!cfRunState) return;
  cfRunState = { ...cfRunState, done: true, text: error ? 'Stopped' : 'Finished', lines: lines || [], files: files || [], error: error || null, failures: failures || [], sublines: sublines || {} };
  cfWriteRunState();
}
