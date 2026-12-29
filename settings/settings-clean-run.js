// settings/settings-clean-run.js
// The cleanup of the existing exports on the settings page: its buttons and its progress.
// Globals: CLEAN_RUN_BUTTONS, cleanRunText, renderCleanRun, askCleanRun, onCleanRunClick
// Depends on: settings/settings-clean.js (readCleanSettings), settings/settings-format.js (settingsBytes, settingsTime),
//             lib/storage-keys.js (EXPORT_CLEAN_RUN_KEY, EXPORT_CLEAN_ASK_KEY), lib/clean-runs.js (the background's run)
// Notes: docs/notes/settings/settings-clean-run.js.md

// The buttons shown for each state of the run. Any other state shows Clean existing exports.
const CLEAN_RUN_BUTTONS = {
  running: ['cleanPause', 'cleanStop'],
  waiting: ['cleanPause', 'cleanStop'],
  paused: ['cleanResume', 'cleanStop']
};

function cleanRunText(run) {
  if (!run) return 'Cleans all files in the chats folder.';
  const count = n => (Number(n) || 0).toLocaleString('en-US');
  const so = `${count(run.checked)} of ${count(run.total)} files checked, ${count(run.cleaned)} cleaned`;
  if (run.state === 'waiting') return `Waiting for the current sync to finish. ${so}.`;
  if (run.state === 'running') return run.total ? `Cleaning: ${so}.` : 'Cleaning...';
  if (run.state === 'paused') {
    if (run.code === 'no-folder') return 'Paused. Choose a data folder, then click Resume.';
    if (run.code === 'permission') return `Paused. Allow access to ${run.folderName || 'your data folder'} in the Data folder section.`;
    return `Paused: ${so}.`;
  }
  if (run.state === 'done') {
    return `Last cleanup, ${settingsTime(run.at)}: ${count(run.checked)} files checked, ${count(run.cleaned)} cleaned, ${settingsBytes(Number(run.saved) || 0)} removed.${run.failed ? ` ${count(run.failed)} not cleaned.` : ''}`;
  }
  return `Stopped: ${so}.`;
}

async function renderCleanRun() {
  let run = null;
  try {
    run = (await chrome.storage.local.get(EXPORT_CLEAN_RUN_KEY))[EXPORT_CLEAN_RUN_KEY] || null;
  } catch (e) {
    console.log('[SETTINGS] The cleanup run was not read:', e.message);
  }
  const shown = CLEAN_RUN_BUTTONS[run && run.state] || ['cleanRun'];
  document.getElementById('cleanRunText').textContent = cleanRunText(run);
  document.querySelectorAll('#cleanRunButtons button').forEach(button => {
    button.hidden = !shown.includes(button.id);
    button.disabled = button.id === 'cleanRun' && !document.getElementById('cleanConfirm').hidden;
  });
}

// want: start, pause, resume or stop. The buttons wait for the background's answer, which changes the run's record.
async function askCleanRun(want) {
  document.getElementById('cleanConfirm').hidden = true;
  document.querySelectorAll('#cleanRunButtons button').forEach(button => { button.disabled = true; });
  if (want === 'pause') document.getElementById('cleanRunText').textContent = 'Pausing...';
  if (want === 'stop') document.getElementById('cleanRunText').textContent = 'Stopping...';
  try {
    await chrome.storage.local.set({ [EXPORT_CLEAN_ASK_KEY]: { want, at: Date.now() } });
  } catch (e) {
    console.log('[SETTINGS] The cleanup was not asked to', want + ':', e.message);
    await renderCleanRun();
    document.getElementById('cleanRunText').textContent = 'That didn\'t work. Please try again.';
  }
}

async function onCleanRunClick() {
  const settings = await readCleanSettings();
  document.getElementById('cleanQuestion').textContent = 'Clean all files in the chats folder? This is permanent.'
    + (settings.tools ? ' File contents and command results will be removed too.' : '');
  document.getElementById('cleanConfirm').hidden = false;
  document.getElementById('cleanRun').disabled = true;
}

document.getElementById('cleanRun').addEventListener('click', () => onCleanRunClick().catch(e => console.log('[SETTINGS] The cleanup settings were not read:', e.message)));
document.getElementById('cleanYes').addEventListener('click', () => askCleanRun('start'));
document.getElementById('cleanPause').addEventListener('click', () => askCleanRun('pause'));
document.getElementById('cleanResume').addEventListener('click', () => askCleanRun('resume'));
document.getElementById('cleanStop').addEventListener('click', () => askCleanRun('stop'));
document.getElementById('cleanNo').addEventListener('click', () => {
  document.getElementById('cleanConfirm').hidden = true;
  renderCleanRun();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[EXPORT_CLEAN_RUN_KEY]) renderCleanRun();
});
