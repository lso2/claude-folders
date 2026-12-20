// popup/popup.js
// Starts the toolbar popup: checks the data folder, loads folder data and wires the header controls.
// Globals: folders, popupReadingFile, categories, allChats, metadata, currentFilter, searchTerm, init, startMainScreen,
//          checkDataFolder, showSetupScreen, showMainScreen, countChatsInData, loadData, usePopupData, drawPopupData,
//          refreshFromDataFile, saveData, setupEventListeners, setStepsOpen, showStepsWhenUnorganized
// Depends on: the lib/ files and popup parts listed in popup/popup.html, popup/popup-setup.js (cfPrepareSetupPopup,
//             cfChooseFolderInPopup, cfShowAccessNotice)
// Notes: docs/notes/popup/popup.js.md

let folders = [];
// True while the data file is read with no data stored in the extension (popup/popup-folders.js renderFolders)
let popupReadingFile = false;
let categories = [];
let allChats = [];
let metadata = {};
let currentFilter = 'all';
let searchTerm = '';

document.addEventListener('DOMContentLoaded', init);

function init() {
  console.log('[POPUP] init');
  
  checkDataFolder().then(hasFolder => {
    if (hasFolder) startMainScreen();
    else showSetupScreen();
  });
}

function startMainScreen() {
  showMainScreen();
  cfShowAccessNotice();
  loadData().then((cacheData) => {
    setupEventListeners();
    showStepsWhenUnorganized();
    renderPopupSyncIcon();
    refreshFromDataFile(cacheData).then(drawn => { if (drawn) showStepsWhenUnorganized(); });
    // The account dropdown and the folders it shows (popup/popup-accounts.js)
    return loadPopupAccounts();
  }).then(() => {
    renderPopupAccountSelect();
    applyPopupAccountView();
  });
}

// A folder whose check failed opens the main screen
async function checkDataFolder() {
  const access = await checkFolderAccess();
  return access.hasHandle || !!access.error;
}

// Step 1 of the data folder setup (popup/popup-setup.js). The button is enabled once the Claude Folders tabs are closed.
function showSetupScreen() {
  document.getElementById('setupScreen').classList.remove('hidden');
  document.getElementById('mainScreen').classList.add('hidden');
  const button = document.getElementById('selectFolderBtn');
  button.addEventListener('click', cfChooseFolderInPopup);
  cfPrepareSetupPopup().finally(() => { button.disabled = false; });
}

// The update check runs with the main screen (lib/update-notice.js)
function showMainScreen() {
  document.getElementById('setupScreen').classList.add('hidden');
  document.getElementById('mainScreen').classList.remove('hidden');
  cfWireUpdateCheck(document.getElementById('popupUpdateCheck'));
  cfAskForUpdate(false);
}

function countChatsInData(data) {
  if (!data || !data.folders) return 0;
  let count = 0;
  data.folders.forEach(f => { if (f.chats) count += f.chats.length; });
  return count;
}

// The popup draws the background's copy of the data first (chrome.storage.local cachedData), so the first drawing
// waits for no read in the data folder. refreshFromDataFile reads the data file after that. Resolves to the copy.
async function loadData() {
  const started = Date.now();
  let cacheData = null;
  try {
    cacheData = (await chrome.storage.local.get('cachedData')).cachedData || null;
  } catch (e) {
    console.log('[POPUP] Cache read failed:', e.message);
  }
  usePopupData(cacheData);
  popupReadingFile = !cacheData;
  drawPopupData();
  console.log('[POPUP] Drawn from the cache:', folders.length, 'folders,', allChats.length, 'chats,', Date.now() - started, 'ms');
  return cacheData;
}

function usePopupData(data) {
  folders = (data && data.folders) || [];
  categories = (data && data.categories) || ['Personal', 'Work', 'Projects'];
  metadata = (data && data.metadata) || {};
  allChats = [];
  folders.forEach(f => {
    if (f.chats) allChats.push(...f.chats);
  });
}

function drawPopupData() {
  renderCategoryFilters();
  renderFolders();
  updateStats();
}

// A data file holding more chats or more folders than the cache is drawn and sent to the background, which keeps
// it. With no cache, the file is drawn. Resolves true when the file was drawn.
async function refreshFromDataFile(cacheData) {
  const started = Date.now();
  let fileData = null;
  try {
    fileData = await readDataFile();
  } catch (e) {
    console.log('[POPUP] File read failed:', e.message);
  }
  const fileChats = countChatsInData(fileData);
  const fileFolders = (fileData && fileData.folders && fileData.folders.length) || 0;
  console.log('[POPUP] Data file read in', Date.now() - started, 'ms:', fileChats, 'chats in', fileFolders, 'folders');
  const fileNewer = fileChats > countChatsInData(cacheData) || fileFolders > ((cacheData && cacheData.folders && cacheData.folders.length) || 0);
  const wasReading = popupReadingFile;
  popupReadingFile = false;
  if (!fileData || (cacheData && !fileNewer)) {
    if (wasReading) drawPopupData();
    return false;
  }
  usePopupData(fileData);
  drawPopupData();
  if (fileNewer) await saveData();
  return true;
}

// The background stores the change and writes the data file through the folder writer. edit describes the one
// change made. For a folder linked to a Claude group, the background queues that change for the group
// (lib/group-pushes.js cfGroupOpsOfEdit).
async function saveData(edit) {
  const data = { folders, categories, metadata };
  try {
    const answer = await chrome.runtime.sendMessage({ action: 'updateCache', data, edit: edit || null });
    if (answer && answer.success && !answer.written) console.log('[POPUP] Saved in the extension; the data file was not written:', answer.error);
    return !!(answer && answer.success);
  } catch (e) {
    console.log('[POPUP] The change was not saved:', e.message);
    return false;
  }
}

function setupEventListeners() {
  document.getElementById('searchInput')?.addEventListener('input', (e) => {
    searchTerm = e.target.value.toLowerCase();
    renderFolders();
  });
  
  document.getElementById('openOrganizerBtn')?.addEventListener('click', async () => {
    try {
      await chrome.runtime.sendMessage({ action: 'openOrganizer' });
    } catch (e) {
      console.log('[POPUP] The organizer was not opened:', e.message);
      cfPageAlert('Organizer not opened', 'The organizer couldn\'t open right now. Please try again in a moment.');
    }
  });
  
  document.getElementById('editCategoriesBtn')?.addEventListener('click', showEditCategoriesModal);
  
  // The steps pane: Ask Claude to Organize, then Apply Claude's Response
  document.getElementById('organizeAutoBtn')?.addEventListener('click', () => askClaudeToOrganize(true));
  document.getElementById('askClaudeBtn')?.addEventListener('click', () => askClaudeToOrganize(false));
  document.getElementById('applyCategoriesBtn')?.addEventListener('click', showApplyCategoriesModal);
  document.getElementById('toggleSetupBtn')?.addEventListener('click', () => {
    const open = document.getElementById('setupInstructions').classList.contains('hidden');
    setStepsOpen(open);
    // The choice is kept for the next popup and the Folders panel (content/cf-panel.js)
    chrome.storage.local.set({ [SETUP_STEPS_OPEN_KEY]: open }).catch(e => console.log('[POPUP] Organize steps choice not stored:', e.message));
  });
  
  document.getElementById('analyticsBtn')?.addEventListener('click', toggleAnalytics);
  document.getElementById('settingsBtn')?.addEventListener('click', () => chrome.runtime.openOptionsPage());
  document.getElementById('backToFoldersBtn')?.addEventListener('click', hideAnalytics);
  
  document.getElementById('coffeeBtn')?.addEventListener('click', () => {
    document.getElementById('coffeeModal')?.classList.remove('hidden');
  });
  
  // The × of each modal and the Cancel buttons of the Rename and Delete modals close them
  document.querySelectorAll('.close-modal, .modal-actions [data-modal]').forEach(btn => {
    btn.addEventListener('click', () => {
      const modalId = btn.dataset.modal;
      document.getElementById(modalId)?.classList.add('hidden');
    });
  });
}

// The square-check button shows and hides the steps pane
function setStepsOpen(open) {
  document.getElementById('setupInstructions')?.classList.toggle('hidden', !open);
  document.getElementById('toggleSetupBtn')?.setAttribute('aria-expanded', String(open));
}

// The square-check's stored choice decides. Before the first click, the steps show while no folders are organized.
async function showStepsWhenUnorganized() {
  let chosen;
  try {
    chosen = (await chrome.storage.local.get(SETUP_STEPS_OPEN_KEY))[SETUP_STEPS_OPEN_KEY];
  } catch (e) {
    console.log('[POPUP] Organize steps choice not read:', e.message);
  }
  if (typeof chosen === 'boolean') {
    setStepsOpen(chosen);
    return;
  }
  const organized = folders.some(f => f.id !== 'unsorted') && categories.length > 0;
  setStepsOpen(!organized);
}
