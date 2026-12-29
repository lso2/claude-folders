// settings/settings-clean.js
// The Clean up exports section's settings: the word lists, one entry on each line, and the rules' checkboxes.
// Globals: CLEAN_LISTS, readCleanSettings, saveCleanSettings, drawCleanLists, renderCleanSection, onCleanListSave, onCleanListReset
// Depends on: lib/clean-defaults.js (cfCleanSettings), lib/storage-keys.js (EXPORT_CLEAN_KEY),
//             settings/settings-format.js (settingsShowResult), settings/settings-clean-run.js (renderCleanRun)
// Notes: docs/notes/settings/settings-clean.js.md

const CLEAN_LISTS = [
  { field: 'words', title: 'Words to remove', help: 'One word or phrase per line. Upper and lower case count the same. Use * for extra letters: bitch* also covers bitches and bitching.' },
  { field: 'replace', title: 'Replacement rules', help: 'One rule per line: word = replacement.' },
  { field: 'keep', title: 'Keep as written', help: 'Names and abbreviations with their exact capitalization, one per line.' }
];

async function readCleanSettings() {
  return cfCleanSettings((await chrome.storage.local.get(EXPORT_CLEAN_KEY))[EXPORT_CLEAN_KEY]);
}

// Stores the changed fields beside the ones stored before. A list that was never saved follows the default list of the
// installed version. True when they were saved.
async function saveCleanSettings(changes, text) {
  const result = document.getElementById('cleanResult');
  try {
    await chrome.storage.local.set({ [EXPORT_CLEAN_KEY]: { ...(await chrome.storage.local.get(EXPORT_CLEAN_KEY))[EXPORT_CLEAN_KEY], ...changes } });
    settingsShowResult(result, text, false);
    return true;
  } catch (e) {
    console.log('[SETTINGS] The cleanup settings were not saved:', e.message);
    settingsShowResult(result, 'This setting wasn\'t saved. Please try again.', true);
    return false;
  }
}

// The three expandable lists, each a text box with Save and Reset
function drawCleanLists() {
  document.getElementById('cleanLists').innerHTML = CLEAN_LISTS.map(({ field, title, help }) => `
    <details class="settings-details">
      <summary>${title} (<span id="cleanCount-${field}"></span>)</summary>
      <p class="settings-muted" id="cleanHelp-${field}">${help}</p>
      <textarea class="settings-textarea" id="cleanList-${field}" rows="12" spellcheck="false" aria-label="${title}" aria-describedby="cleanHelp-${field}"></textarea>
      <div class="settings-actions">
        <button type="button" class="btn" data-clean-save="${field}">Save</button>
        <button type="button" class="btn btn-light" data-clean-reset="${field}">Reset to default</button>
      </div>
    </details>`).join('');
}

// A list with typing that is not saved yet keeps its text: the section is drawn again whenever the tab is shown
async function renderCleanSection() {
  if (!document.getElementById('cleanList-words')) drawCleanLists();
  let settings = cfCleanSettings(null);
  try {
    settings = await readCleanSettings();
  } catch (e) {
    console.log('[SETTINGS] The cleanup settings were not read:', e.message);
  }
  document.querySelectorAll('[data-clean]').forEach(box => { box.checked = settings[box.dataset.clean]; });
  CLEAN_LISTS.forEach(({ field }) => {
    const box = document.getElementById(`cleanList-${field}`);
    document.getElementById(`cleanCount-${field}`).textContent = settings[field].length;
    if (box.dataset.stored !== undefined && box.value !== box.dataset.stored) return;
    box.value = settings[field].join('\n');
    box.dataset.stored = box.value;
  });
  await renderCleanRun();
}

// Empty lines and entries written twice are left out
async function onCleanListSave(field, lines) {
  const seen = new Set();
  const entries = lines.map(line => line.trim()).filter(line => line && !seen.has(line.toLowerCase()) && seen.add(line.toLowerCase()));
  const list = CLEAN_LISTS.find(item => item.field === field);
  if (!await saveCleanSettings({ [field]: entries }, `${list.title} saved.`)) return;
  delete document.getElementById(`cleanList-${field}`).dataset.stored;
  await renderCleanSection();
}

// The stored list is removed, and the box follows the default list again
async function onCleanListReset(field) {
  if (!await saveCleanSettings({ [field]: undefined }, 'Default list restored.')) return;
  delete document.getElementById(`cleanList-${field}`).dataset.stored;
  await renderCleanSection();
}

document.getElementById('cleanLists').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  if (button.dataset.cleanSave) onCleanListSave(button.dataset.cleanSave, document.getElementById(`cleanList-${button.dataset.cleanSave}`).value.split('\n'));
  if (button.dataset.cleanReset) onCleanListReset(button.dataset.cleanReset);
});
document.querySelectorAll('[data-clean]').forEach(box => {
  box.addEventListener('change', () => saveCleanSettings({ [box.dataset.clean]: box.checked }, 'Saved.'));
});
