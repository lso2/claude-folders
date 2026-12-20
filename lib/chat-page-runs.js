// lib/chat-page-runs.js
// Runs the chat page backfill from the service worker, one offscreen step after another until every export is checked.
// Loaded by the service worker (CF_BACKGROUND_FILES in background.js).
// Globals: cfChatPagesRunning, cfChatPagesNext, cfPagesCount, cfRunWriting, cfChatPagesPass, cfUpdateChatPages
// Depends on: lib/folder-worker.js (askFolderWorker), lib/storage-keys.js (RUN_STATE_KEY), lib/auto-sync.js
//             (CF_AUTO_SYNC_BUSY_MS), lib/chat-page-backfill.js (folderWriteChatPages, in the offscreen document)
// Notes: docs/notes/lib/chat-page-runs.js.md

// True while a pass runs. A start asked for during a pass is held in cfChatPagesNext by its reason, for the pass after it.
let cfChatPagesRunning = false;
let cfChatPagesNext = null;

// "1 chat page", "4,319 chat pages"
function cfPagesCount(n, word) {
  const count = Number(n) || 0;
  return `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`;
}

// True while a sync, export or import run in a claude.ai tab is unfinished and its record changed within
// CF_AUTO_SYNC_BUSY_MS (content/cf-run-state.js)
async function cfRunWriting() {
  const state = (await chrome.storage.local.get(RUN_STATE_KEY))[RUN_STATE_KEY];
  return !!(state && !state.done && Date.now() - (state.at || 0) < CF_AUTO_SYNC_BUSY_MS);
}

// One pass over chats/, step after step. A run writing exports, a data folder without access or a failed step ends the
// pass with one line. The next start checks every export again. why: the start's reason, for the console.
async function cfChatPagesPass(why) {
  const started = Date.now();
  const sum = { total: 0, written: 0, current: 0, failed: 0 };
  let after = null;
  for (;;) {
    if (await cfRunWriting()) {
      console.log(`[PAGES] A run is writing exports (${why}). The chat pages continue once it ends.`);
      return;
    }
    const step = await askFolderWorker({ action: 'folderWriteChatPages', after }, { success: false });
    if (!step || !step.success) {
      console.log(`[PAGES] Chat pages stopped (${why}):`, (step && (step.error || step.code)) || 'the folder writer gave no reason');
      return;
    }
    sum.total = step.total;
    sum.written += step.written;
    sum.current += step.current;
    sum.failed += step.failed;
    if (step.written) console.log(`[PAGES] Wrote ${cfPagesCount(step.written, 'chat page')}, ${(Number(step.remaining) || 0).toLocaleString('en-US')} left, in ${step.ms} ms`);
    if (step.failed) console.log(`[PAGES] ${cfPagesCount(step.failed, 'chat page')} not written. The first:`, step.firstError);
    if (typeof step.next !== 'string' || step.next === after) break;
    after = step.next;
  }
  console.log(`[PAGES] Checked ${cfPagesCount(sum.total, 'export')} (${why}): ${cfPagesCount(sum.written, 'chat page')} written,`,
    `${sum.current.toLocaleString('en-US')} current, ${sum.failed.toLocaleString('en-US')} not written, in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

// Starts a pass, or one more pass after the pass in progress. Only one pass runs at a time, and its steps run one
// after another.
async function cfUpdateChatPages(why) {
  if (cfChatPagesRunning) {
    cfChatPagesNext = why;
    return;
  }
  cfChatPagesRunning = true;
  let reason = why;
  try {
    while (reason) {
      cfChatPagesNext = null;
      await cfChatPagesPass(reason);
      reason = cfChatPagesNext;
    }
  } catch (e) {
    console.log(`[PAGES] Chat pages stopped (${reason}):`, `${e.name}: ${e.message}`);
  } finally {
    cfChatPagesRunning = false;
  }
}

// The end of a sync, export or import run starts a pass (content/cf-run-state.js cfRunFinish)
chrome.storage.onChanged.addListener((changes, area) => {
  const change = area === 'local' ? changes[RUN_STATE_KEY] : null;
  const state = change && change.newValue;
  if (!state || !state.done) return;
  const before = change.oldValue;
  if (before && before.done && before.startedAt === state.startedAt) return;
  cfUpdateChatPages(`${state.run || 'sync'} run ended`);
});
chrome.runtime.onStartup.addListener(() => cfUpdateChatPages('browser start'));
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install' || details.reason === 'update') cfUpdateChatPages(`extension ${details.reason}`);
});
