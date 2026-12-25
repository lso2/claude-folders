// content/cf-import-controls.js
// The import run's progress bar with Pause, Resume, Stop and the × that hides the bar.
// Globals: CF_IMPORT_STOP_KEY, CF_IMPORT_PAUSE_KEY, CF_IMPORT_HIDE_KEY, cfImportStopRequested, cfImportPauseReason,
//          cfClearImportFlags, cfPauseImport, cfResumeImportRun, cfStopImport, cfHideImportBar, cfRevealImportBar,
//          cfImportBarText, cfShowImportBar
// Depends on: content/cf-notify.js (showSyncProgressBar, hideSyncProgressBar), content/cf-import-record.js
//             (cfImportRunNote), content/cf-import.js (cfImportLive)
// Notes: docs/notes/content/cf-import-controls.js.md

// The flags are in the run tab's sessionStorage and apply on each page the run loads.
// Stop starts no further chat, and the run ends once the started ones are finished.
const CF_IMPORT_STOP_KEY = 'cf-import-stop';
// 'request' after Pause, 'batch' at the end of a batch, 'draft' when the message box has the person's own unsent
// message, 'model' when the chosen model or effort could not be set. No chat is started until Resume.
const CF_IMPORT_PAUSE_KEY = 'cf-import-pause';
const CF_IMPORT_HIDE_KEY = 'cf-import-hide';

function cfImportStopRequested() {
  return sessionStorage.getItem(CF_IMPORT_STOP_KEY) === '1';
}

function cfImportPauseReason() {
  return sessionStorage.getItem(CF_IMPORT_PAUSE_KEY);
}

function cfClearImportFlags() {
  [CF_IMPORT_STOP_KEY, CF_IMPORT_PAUSE_KEY, CF_IMPORT_HIDE_KEY].forEach(key => sessionStorage.removeItem(key));
}

// A pause the person did not click shows a hidden bar again, for its Resume
function cfPauseImport(reason) {
  sessionStorage.setItem(CF_IMPORT_PAUSE_KEY, reason);
  if (reason !== 'request') sessionStorage.removeItem(CF_IMPORT_HIDE_KEY);
  console.log('[IMPORT] Paused:', reason);
  cfShowImportBar();
}

function cfResumeImportRun() {
  sessionStorage.removeItem(CF_IMPORT_PAUSE_KEY);
  console.log('[IMPORT] Resumed');
  cfShowImportBar();
  if (cfImportLive) cfImportLive.wake();
}

function cfStopImport() {
  sessionStorage.setItem(CF_IMPORT_STOP_KEY, '1');
  sessionStorage.removeItem(CF_IMPORT_PAUSE_KEY);
  console.log('[IMPORT] Stop requested');
  cfShowImportBar();
  if (cfImportLive) cfImportLive.wake();
}

function cfHideImportBar() {
  sessionStorage.setItem(CF_IMPORT_HIDE_KEY, '1');
  hideSyncProgressBar();
}

// Import from another account shows the bar of the run in this tab again
function cfRevealImportBar() {
  sessionStorage.removeItem(CF_IMPORT_HIDE_KEY);
  cfShowImportBar();
}

function cfImportBarText(live) {
  const queue = live.queue;
  const total = queue.items.length;
  const running = queue.active.length;
  const replies = `${running} ${running === 1 ? 'reply' : 'replies'}`;
  const sending = live.sending ? `, sending ${queue.index + 1}` : '';
  if (cfImportStopRequested()) return `Stopping${sending}${running ? `, waiting for ${replies}` : ''}`;
  const pause = cfImportPauseReason();
  if (pause === 'draft') return `Paused: send or clear your draft message${running ? `, ${replies} running` : ''}`;
  if (pause === 'model') return `Paused: ${queue.unset} couldn't be selected in Claude`;
  if (pause) {
    const batch = pause === 'batch' ? ` batch ${queue.index / queue.batchSize} of ${Math.ceil(total / queue.batchSize)},` : '';
    return `Paused after${batch} ${queue.index} of ${total}${sending}${running ? `, ${replies} running` : ''}`;
  }
  if (live.sending) return `Importing ${queue.index + 1} of ${total}${running ? ` (${running} running)` : ''}: ${live.sending}`;
  if (queue.groups.length && !queue.groupIds) return `Recreating ${queue.groups.length} group${queue.groups.length === 1 ? '' : 's'}`;
  if (running) return `Started ${queue.index} of ${total}, waiting for ${replies}`;
  return `Importing ${Math.min(queue.index + 1, total)} of ${total}`;
}

// Also writes the text to the run record the popup and the organizer read
function cfShowImportBar() {
  const live = cfImportLive;
  if (!live) return;
  const text = cfImportBarText(live);
  cfImportRunNote(text);
  if (sessionStorage.getItem(CF_IMPORT_HIDE_KEY)) return;
  const pause = { key: 'pause', label: 'Pause', onClick: () => cfPauseImport('request') };
  const resume = { key: 'resume', label: 'Resume', onClick: cfResumeImportRun };
  const stop = { key: 'stop', label: 'Stop', onClick: cfStopImport };
  const close = { key: 'close', label: '\u00d7', title: 'Hide this bar. The import keeps running, and Import from another account in the Folders panel shows the bar again.', onClick: cfHideImportBar };
  const paused = !!cfImportPauseReason();
  if (cfImportStopRequested()) showSyncProgressBar(text, [close]);
  else showSyncProgressBar(text, [paused ? resume : pause, stop, close], paused);
}
