// settings/settings-transfer.js
// Saves the extension's settings as a JSON file and reads such a file back in.
// Globals: SETTINGS_FILE_APP, SETTINGS_FILE_CHECKS, settingsFileCheck, exportSettingsFile, importSettingsFile
// Depends on: lib/storage-keys.js (the setting key names), lib/clean-defaults.js (EXPORT_CLEAN_DEFAULT), settings/settings-format.js (settingsShowResult),
//             settings/settings.js (renderSettings)
// Notes: docs/notes/settings/settings-transfer.js.md

const SETTINGS_FILE_APP = 'claude-folders-settings';

// Each setting saved in the file, with the check its value must pass when a file is read in.
// Folder data, sync watermarks and export records are not settings and are left out.
const SETTINGS_FILE_CHECKS = {
  [ACCOUNT_VIEW_DEFAULT_KEY]: v => v === 'this' || v === 'all',
  [MIGRATION_REQUEST_KEY]: v => v === 'short' || v === 'full',
  [SETUP_STEPS_OPEN_KEY]: v => typeof v === 'boolean',
  [AUTO_SYNC_KEY]: v => !!v && typeof v.enabled === 'boolean' && AUTO_SYNC_MINUTES.includes(v.minutes),
  [ORGANIZER_LAYOUT_KEY]: v => !!v && Number.isFinite(v.width) && typeof v.collapsed === 'boolean',
  [SETTINGS_LAYOUT_KEY]: v => !!v && Number.isFinite(v.width) && typeof v.collapsed === 'boolean',
  [ORGANIZER_HOME_VIEW_KEY]: v => ['list', 'cards', 'categories'].includes(v),
  [EXPORT_CLEAN_KEY]: v => !!v && Object.entries(EXPORT_CLEAN_DEFAULT).every(([field, value]) => v[field] === undefined || (Array.isArray(value)
    ? Array.isArray(v[field]) && v[field].every(line => typeof line === 'string') : typeof v[field] === 'boolean')),
  [CHAT_LIST_SORT_KEY]: v => !!v && ['name', 'recent', 'oldest', 'exported'].includes(v.key) && (v.dir === 'asc' || v.dir === 'desc')
};

// The check for a key: a fixed setting, or a login's Folders panel view (ACCOUNT_VIEW_KEY_PREFIX + account key)
function settingsFileCheck(key) {
  if (SETTINGS_FILE_CHECKS[key]) return SETTINGS_FILE_CHECKS[key];
  if (key.startsWith(ACCOUNT_VIEW_KEY_PREFIX)) return v => typeof v === 'string' && /^(all|acct:.+|org:[^:]+:.*)$/.test(v);
  return null;
}

async function exportSettingsFile() {
  const result = document.getElementById('settingsFileResult');
  try {
    const all = await chrome.storage.local.get(null);
    const settings = {};
    Object.keys(all).filter(key => settingsFileCheck(key)).sort().forEach(key => { settings[key] = all[key]; });
    const file = { app: SETTINGS_FILE_APP, version: chrome.runtime.getManifest().version, exportedAt: new Date().toISOString(), settings };
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'claude-folders-settings.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const count = Object.keys(settings).length;
    settingsShowResult(result, `${count} setting${count === 1 ? '' : 's'} saved to claude-folders-settings.json.`, false);
  } catch (e) {
    console.log('[SETTINGS] The settings file was not saved:', e.message);
    settingsShowResult(result, 'The settings file couldn\'t be saved right now. Please try again.', true);
  }
}

// Settings that fail their check, or that this version does not have, are skipped. The result counts them, and their
// keys go to the console. A file that is not a settings file is named in plain words, with its reason in the console.
async function importSettingsFile(file) {
  const result = document.getElementById('settingsFileResult');
  let text;
  try {
    text = await file.text();
  } catch (e) {
    console.log('[SETTINGS] The settings file was not read:', file.name, e.message);
    settingsShowResult(result, `${file.name} couldn't be read. Please choose it again.`, true);
    return;
  }
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    console.log('[SETTINGS] The settings file is not JSON:', file.name, e.message);
  }
  if (!parsed || parsed.app !== SETTINGS_FILE_APP || !parsed.settings || typeof parsed.settings !== 'object') {
    settingsShowResult(result, `${file.name} isn't a Claude Folders settings file. Choose a file saved with Export settings.`, true);
    return;
  }
  const accepted = {};
  const skipped = [];
  Object.entries(parsed.settings).forEach(([key, value]) => {
    const check = settingsFileCheck(key);
    if (check && check(value)) accepted[key] = value;
    else skipped.push(key);
  });
  try {
    await chrome.storage.local.set(accepted);
  } catch (e) {
    console.log('[SETTINGS] The settings from the file were not saved:', e.message);
    settingsShowResult(result, `The settings in ${file.name} weren't saved. Please try again.`, true);
    return;
  }
  if (skipped.length) console.log('[SETTINGS] Settings skipped from', file.name + ':', skipped.join(', '));
  const count = Object.keys(accepted).length;
  const skippedText = skipped.length ? ` ${skipped.length} ${skipped.length === 1 ? 'setting was' : 'settings were'} skipped.` : '';
  settingsShowResult(result, `${count} setting${count === 1 ? '' : 's'} read from ${file.name}.${skippedText}`, false);
  await renderSettings().catch(e => console.log('[SETTINGS] The page was not drawn again after the import:', e.message));
}

document.getElementById('settingsExport').addEventListener('click', exportSettingsFile);
document.getElementById('settingsImport').addEventListener('click', () => document.getElementById('settingsImportFile').click());
document.getElementById('settingsImportFile').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (file) importSettingsFile(file);
});
