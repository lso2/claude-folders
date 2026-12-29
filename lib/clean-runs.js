// lib/clean-runs.js
// Runs the cleanup of the existing exports from the service worker: start, pause, resume and stop.
// Loaded by the service worker (CF_BACKGROUND_FILES in background.js).
// Globals: CF_CLEAN_WAIT_MS, CF_CLEAN_NO_SUMS, cfCleanRunning, cfCleanHaltState, cfReadCleanRun, cfNoteCleanRun, cfCleanPause,
//          cfRunCleanSteps, cfStartCleanRun, cfResumeCleanRun, cfHaltCleanRun
// Depends on: lib/folder-worker.js (askFolderWorker), lib/chat-page-runs.js (cfRunWriting), lib/storage-keys.js
//             (EXPORT_CLEAN_RUN_KEY, EXPORT_CLEAN_ASK_KEY), lib/clean-files.js (folderCleanExports, folderHaltClean, offscreen)
// Notes: docs/notes/lib/clean-runs.js.md

// The pause between two looks at a sync, export or import run that is writing exports
const CF_CLEAN_WAIT_MS = 5000;
const CF_CLEAN_NO_SUMS = { total: 0, checked: 0, cleaned: 0, saved: 0, failed: 0 };
let cfCleanRunning = false;
// 'paused' or 'stopped' once the person asked for it, until the run has ended
let cfCleanHaltState = null;

async function cfReadCleanRun() {
  return (await chrome.storage.local.get(EXPORT_CLEAN_RUN_KEY))[EXPORT_CLEAN_RUN_KEY] || null;
}

// The run's record: { state, at, after, code, folderName, ...the sums }. state is running, waiting, paused, stopped or
// done. after is the last chat checked, and a resumed run starts behind it. code names what paused a run by itself.
async function cfNoteCleanRun(record) {
  await chrome.storage.local.set({ [EXPORT_CLEAN_RUN_KEY]: { ...record, at: Date.now() } });
}

// Waits for ms, or until a pause or stop is asked for
async function cfCleanPause(ms) {
  const until = Date.now() + ms;
  while (!cfCleanHaltState && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 250));
}

async function cfRunCleanSteps(from) {
  const sum = { ...CF_CLEAN_NO_SUMS };
  let after = from && typeof from.after === 'string' ? from.after : null;
  // Without a position the run starts at the first chat, and its counts at 0
  if (after !== null) Object.keys(sum).forEach(field => { sum[field] = Number(from[field]) || 0; });
  while (!cfCleanHaltState) {
    if (await cfRunWriting()) {
      await cfNoteCleanRun({ ...sum, after, state: 'waiting' });
      await cfCleanPause(CF_CLEAN_WAIT_MS);
      continue;
    }
    await cfNoteCleanRun({ ...sum, after, state: 'running' });
    const step = await askFolderWorker({ action: 'folderCleanExports', after }, { success: false });
    if (!step || !step.success) {
      console.log('[CLEAN] The cleanup paused:', (step && (step.error || step.code)) || 'the folder writer gave no reason');
      await cfNoteCleanRun({ ...sum, after, state: 'paused', code: (step && step.code) || 'failed', folderName: (step && step.folderName) || null });
      return;
    }
    sum.total = step.total;
    ['checked', 'cleaned', 'saved', 'failed'].forEach(field => { sum[field] += step[field]; });
    if (step.firstError) console.log('[CLEAN]', step.failed, 'chats not cleaned. The first:', step.firstError);
    if (typeof step.next !== 'string') {
      console.log('[CLEAN] Checked', sum.checked, 'exports,', sum.cleaned, 'cleaned,', sum.saved, 'characters removed,', sum.failed, 'chats not cleaned');
      await cfNoteCleanRun({ ...sum, state: 'done' });
      return;
    }
    after = step.next;
  }
  await cfNoteCleanRun({ ...sum, after, state: cfCleanHaltState });
}

// Only one run at a time. read gives the record to go on from, or null for a run from the first chat.
async function cfStartCleanRun(read) {
  if (cfCleanRunning) return;
  cfCleanRunning = true;
  cfCleanHaltState = null;
  try {
    const from = await read();
    if (from !== undefined) await cfRunCleanSteps(from);
  } catch (e) {
    console.log('[CLEAN] The cleanup paused:', `${e.name}: ${e.message}`);
    await cfReadCleanRun().then(run => cfNoteCleanRun({ ...run, state: 'paused', code: 'failed' })).catch(() => {});
  } finally {
    cfCleanRunning = false;
  }
}

// Goes on with a run in one of the states: undefined from the reader starts nothing
function cfResumeCleanRun(states) {
  return cfStartCleanRun(async () => {
    const run = await cfReadCleanRun();
    return run && states.includes(run.state === 'paused' && run.code ? 'blocked' : run.state) ? run : undefined;
  });
}

// A run in progress ends after its current chat. A paused run that is stopped has its record changed here.
async function cfHaltCleanRun(state) {
  if (cfCleanRunning) {
    cfCleanHaltState = state;
    await askFolderWorker({ action: 'folderHaltClean' }, { success: false });
    return;
  }
  const run = await cfReadCleanRun();
  if (run && ['running', 'waiting', 'paused'].includes(run.state)) await cfNoteCleanRun({ ...run, state, code: null });
}

// The settings page asks through EXPORT_CLEAN_ASK_KEY: { want, at }, want is start, pause, resume or stop
chrome.storage.onChanged.addListener((changes, area) => {
  const change = area === 'local' ? changes[EXPORT_CLEAN_ASK_KEY] : null;
  const want = change && change.newValue && change.newValue.want;
  if (want === 'start') cfStartCleanRun(async () => null);
  else if (want === 'resume') cfResumeCleanRun(['running', 'waiting', 'paused', 'blocked']);
  else if (want === 'pause' || want === 'stop') {
    cfHaltCleanRun(want === 'pause' ? 'paused' : 'stopped').catch(e => console.log('[CLEAN] The cleanup was not halted:', e.message));
  }
});

// A run cut off by the browser closing or by a reload of the extension goes on when the service worker starts. A record
// without a position is from before Pause and Resume, and is shown as paused.
cfStartCleanRun(async () => {
  const run = await cfReadCleanRun();
  if (!run || !['asked', 'running', 'waiting'].includes(run.state)) return undefined;
  if (run.after !== undefined) return run;
  await cfNoteCleanRun({ ...run, state: 'paused' });
  return undefined;
});
