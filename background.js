// background.js
// Service worker that answers extension messages against the cached folder data.
// Globals: cachedData, currentAccountKey, acctKey, persist, broadcastDataUpdated, broadcastToClaudeTabs,
//          countChatsIn, overlapRatioWithScraped, syncDataToDisk, fileImportedChat, reloadClaudeTabs,
//          cfCacheLoad, loadCachedData, countBgChats, cfLinkFoldersAfterWrite, handleMessage, CF_BACKGROUND_FILES
// Notes: docs/notes/background.js.md

// The background's other files, run in this order before the code below
const CF_BACKGROUND_FILES = ['lib/build-reload.js', 'lib/background-build.js', 'lib/helper-host.js', 'lib/storage-keys.js',
  'lib/activity-kinds.js', 'lib/activity-log.js', 'lib/run-failures.js', 'lib/activity-watch.js',
  'lib/account-identity.js', 'lib/account-migrate.js', 'lib/account-entries.js', 'lib/accounts.js', 'lib/tab-handoff.js', 'lib/organize-tabs.js',
  'lib/shell-address.js', 'lib/claude-tab.js', 'lib/account-restore.js', 'lib/auto-sync.js', 'lib/first-run.js', 'lib/library-refresh.js',
  'lib/clean-defaults.js', 'lib/folder-worker.js', 'lib/chat-page-runs.js', 'lib/clean-runs.js', 'lib/every-visit.js', 'lib/setup-tabs.js', 'lib/update-check.js', 'lib/group-pushes.js', 'lib/group-folders.js'];
importScripts(...CF_BACKGROUND_FILES);

let cachedData = null;
let currentAccountKey = null;

// Each signed-in account keeps its own folders under cfData_<key>. `cachedData`
// is always a mirror of the active account so the organizer page and the
// offscreen disk-writer (both read `cachedData`) keep working unchanged.
function acctKey(key) { return 'cfData_' + (key || currentAccountKey || 'default'); }

async function persist() {
  if (!cachedData) return;
  const obj = { cachedData };
  if (currentAccountKey) obj[acctKey()] = cachedData;
  await chrome.storage.local.set(obj);
}

async function broadcastToClaudeTabs(message) {
  const tabs = await chrome.tabs.query({ url: 'https://claude.ai/*' });
  for (const tab of tabs) {
    try { await chrome.tabs.sendMessage(tab.id, message); } catch (e) {}
  }
}

async function broadcastDataUpdated() {
  await broadcastToClaudeTabs({ action: 'dataUpdated' });
}

function countChatsIn(data) {
  let n = 0;
  data?.folders?.forEach(f => { if (f.chats) n += f.chats.length; });
  return n;
}

// How much of the data we currently hold actually belongs to the just-scraped
// account. Near zero means the held data is a different account's, so the caller
// starts this account fresh instead of mixing the two together.
function overlapRatioWithScraped(scrapedIds) {
  const haveIds = [];
  cachedData?.folders?.forEach(f => f.chats?.forEach(c => haveIds.push(c.id)));
  if (haveIds.length < 50 || scrapedIds.size < 50) return 1; // too little to judge: kept
  let overlap = 0;
  haveIds.forEach(id => { if (scrapedIds.has(id)) overlap++; });
  return overlap / haveIds.length;
}

// Writes the cached data to the data folder, with the button color for the offline library's data.js
async function syncDataToDisk() {
  let buttonColor = null;
  try {
    buttonColor = (await chrome.storage.local.get(BUTTON_COLOR_KEY))[BUTTON_COLOR_KEY] || null;
  } catch (e) {
    console.log('[BG] Button color not read:', e.message);
  }
  const response = await askFolderWorker({ action: 'folderSyncToDisk', data: cachedData, accountKey: currentAccountKey, buttonColor }, { success: false });
  console.log('[BG] syncToDisk:', response?.success, response?.error || '');
  return response;
}

// A new button color is written into data.js for the offline library (standalone/library-color.js)
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local' || !changes[BUTTON_COLOR_KEY]) return;
  if (!cachedData) await loadCachedData();
  syncDataToDisk();
});

// An imported chat is filed under a folder named for the project it was shared in
// replaces: the ids of earlier imports of the same chat, deleted in Claude since. Their folder entries are removed.
async function fileImportedChat(chat, folderId, folderName, category, replaces) {
  if (!cachedData) await loadCachedData();
  if (!Array.isArray(cachedData.categories)) cachedData.categories = [];
  if (!cachedData.categories.includes(category)) cachedData.categories.push(category);
  let folder = cachedData.folders.find(f => f.id === folderId);
  if (!folder) {
    folder = { id: folderId, category, name: folderName, chats: [] };
    cachedData.folders.push(folder);
  }
  cachedData.folders.forEach(f => { f.chats = (f.chats || []).filter(c => c.id !== chat.id && !replaces.includes(c.id)); });
  folder.chats.push(chat);
  cfTagChats(cachedData, currentAccountKey);
  await persist();
  await syncDataToDisk();
  await broadcastDataUpdated();
  return { success: true, folderId: folder.id };
}

// Load cached data on startup. Every message waits for the load in progress (handleMessage).
chrome.runtime.onStartup.addListener(() => { cfCacheLoad = loadCachedData(); });
chrome.runtime.onInstalled.addListener(() => { cfCacheLoad = loadCachedData(); });

// A tab opened before an update keeps the old content scripts, cut off from the
// extension, until it loads again. claude.ai restores the composer draft on reload.
async function reloadClaudeTabs(details) {
  if (!details || details.reason !== 'update') return;
  const tabs = await chrome.tabs.query({ url: 'https://claude.ai/*' });
  for (const tab of tabs) {
    try {
      await chrome.tabs.reload(tab.id);
    } catch (e) {
      console.log('[BG] Could not reload tab', tab.id, '-', e.message);
    }
  }
  console.log('[BG] Updated to', chrome.runtime.getManifest().version + ':', 'reloaded', tabs.length, 'claude.ai tabs');
}
chrome.runtime.onInstalled.addListener(reloadClaudeTabs);

// The worker stops after 30 seconds without events and starts again on the next one. With the account of the last
// claude.ai tab read back at that start, every save also reaches that account's slot.
async function loadCachedData() {
  try {
    const result = await chrome.storage.local.get(['cachedData', 'activeAccountKey']);
    if (result.activeAccountKey && !currentAccountKey) currentAccountKey = result.activeAccountKey;
    if (result.cachedData && result.cachedData.folders) {
      cachedData = result.cachedData;
      console.log('[BG] Loaded cache:', cachedData.folders?.length, 'folders,', countBgChats(), 'chats');
    } else {
      cachedData = { folders: [], categories: ['Personal', 'Work', 'Projects'], metadata: {} };
      console.log('[BG] No cache found, using defaults');
    }
  } catch (e) {
    console.log('[BG] Error loading cache:', e.message);
    cachedData = { folders: [], categories: ['Personal', 'Work', 'Projects'], metadata: {} };
  }
}

function countBgChats() {
  let count = 0;
  if (cachedData?.folders) {
    cachedData.folders.forEach(f => { if (f.chats) count += f.chats.length; });
  }
  return count;
}

// A page's folder write. Its one described edit becomes queued group changes, and the folders linked to Claude's
// groups are brought back in line with the groups last read (lib/group-pushes.js, lib/group-folders.js).
// before is the data held before the write.
async function cfLinkFoldersAfterWrite(before, edit) {
  await cfQueueGroupPushes(cfGroupOpsOfEdit(edit, before, cachedData));
  const known = new Map();
  ((before && before.folders) || []).forEach(f => (f.chats || []).forEach(c => known.set(c.id, c)));
  await cfReapplyGroups(cachedData, currentAccountKey || 'default', known);
}

// Initialize cache
let cfCacheLoad = loadCachedData();

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender, sendResponse);
  return true;
});

async function handleMessage(message, sender, sendResponse) {
  try {
    await cfCacheLoad;
    switch (message.action) {

      case 'setAccount': {
        // Switch the active account. Each account gets only its own folders.
        const key = message.accountKey || 'default';
        const switched = !(key === currentAccountKey && cachedData && cachedData.folders && cachedData.folders.length);
        let adopted = null;
        if (switched) {
          const nonEmpty = d => d && Array.isArray(d.folders) && d.folders.length;
          const slot = await chrome.storage.local.get(acctKey(key));
          let data = slot[acctKey(key)];
          // A login keyed by its organization before 1.4.0 moves to its own key (lib/account-migrate.js)
          if (!nonEmpty(data)) {
            adopted = await cfAdoptLegacySlot(key, message.legacyKey || null, message.account || null);
            if (adopted) data = adopted;
          }
          // Storage emptied by removing the extension: the login's folders are read from its data file (lib/account-restore.js)
          if (!nonEmpty(data)) data = (await cfReadAccountFile(key)) || data;
          if (!nonEmpty(data)) {
            // Folders saved before per-account slots existed go to the first account that signs in.
            // Once another account has its own slot, a new account starts empty.
            const all = await chrome.storage.local.get(null);
            const otherAccounts = Object.keys(all).filter(k => k.startsWith('cfData_') && k !== acctKey(key) && k !== 'cfData_default' && nonEmpty(all[k]));
            const legacy = nonEmpty(all.cfData_default) ? all.cfData_default : (nonEmpty(all.cachedData) ? all.cachedData : null);
            data = !otherAccounts.length && legacy ? legacy : (data || { folders: [], categories: ['Personal', 'Work', 'Projects'], metadata: {} });
            console.log('[BG] Account', key, 'has no folders yet:', otherAccounts.length ? `starting empty beside ${otherAccounts.length} other account slots` : (legacy ? 'adopting folders saved before account slots' : 'starting empty'));
          }
          currentAccountKey = key;
          cachedData = data;
          // The offscreen writer has no page context, so the key it needs to name
          // this account's data file is persisted here
          await chrome.storage.local.set({ activeAccountKey: key });
          console.log('[BG] Account', key, '-', countChatsIn(cachedData), 'chats');
        }
        // The account's email and name in its data, and its key on each chat (lib/account-identity.js)
        const identified = cfApplyAccountIdentity(cachedData, key, message.account || null);
        if (switched || identified) await persist();
        if (adopted) {
          await syncDataToDisk();
          await cfRetireLegacyFile(message.legacyKey, message.account && message.account.uuid);
        } else if (identified) {
          syncDataToDisk();
        }
        if (switched) await broadcastDataUpdated();
        sendResponse({ success: true });
        break;
      }

      case 'getData': {
        // Return cached data for the active account
        if (!cachedData) await loadCachedData();
        const allChats = [];
        cachedData.folders?.forEach(f => f.chats?.forEach(c => allChats.push(c)));
        sendResponse({
          success: true,
          folders: cachedData.folders || [],
          categories: cachedData.categories || ['Personal', 'Work', 'Projects'],
          metadata: cachedData.metadata || {},
          allChats
        });
        break;
      }
        
      case 'saveData': {
        // Sent by the content script after organizing: the cache is updated and the file sync starts
        console.log('[BG] saveData received');
        const beforeSave = cachedData;
        cachedData = message.data;
        await cfLinkFoldersAfterWrite(beforeSave, null);
        cfTagChats(cachedData, currentAccountKey);
        await persist();
        console.log('[BG] Cache updated:', cachedData.folders?.length, 'folders');
        // Write to the user's folder via the offscreen document
        await syncDataToDisk();
        await broadcastDataUpdated();
        sendResponse({ success: true });
        break;
      }
      
      case 'updateCache': {
        // A change saved in the popup or the organizer, with the edit it made. The data file is written through the
        // folder writer, the one place holding the folder grant.
        const beforeUpdate = cachedData;
        cachedData = message.data;
        await cfLinkFoldersAfterWrite(beforeUpdate, message.edit || null);
        cfTagChats(cachedData, currentAccountKey);
        await persist();
        console.log('[BG] Cache updated:', cachedData.folders?.length, 'folders');
        const written = await syncDataToDisk();
        await broadcastDataUpdated();
        sendResponse({ success: true, written: !!(written && written.success), error: (written && written.error) || null });
        break;
      }

      case 'dataUpdated':
        await broadcastDataUpdated();
        sendResponse({ success: true });
        break;
        
      case 'createFolder':
        if (!cachedData) await loadCachedData();
        cachedData.folders.push(message.folder);
        cfTagChats(cachedData, currentAccountKey);
        await persist();
        // Tell popup to sync to disk
        syncDataToDisk();
        sendResponse({ success: true });
        break;
        
      case 'assignChatToFolder': {
        if (!cachedData) await loadCachedData();
        const folder = cachedData.folders.find(f => f.id === message.folderId);
        if (folder) {
          // A chat moved into or out of a folder linked to a Claude group changes that group (lib/group-pushes.js)
          await cfQueueGroupPushes(cfGroupOpsOfMove(message.chat.id, cfGroupFolderOfChat(cachedData, message.chat.id), folder));
          // Remove from other folders first
          cachedData.folders.forEach(f => {
            f.chats = f.chats.filter(c => c.id !== message.chat.id);
          });
          folder.chats.push(message.chat);
          cfTagChats(cachedData, currentAccountKey);
          await persist();
          // Tell popup to sync to disk
          syncDataToDisk();
        }
        sendResponse({ success: true });
        break;
      }
        
      case 'scrapedChats':
        if (!cachedData) await loadCachedData();
        // Folder access may have been missing when this login was set up. A sync has it, and the login's
        // data file is read before the sync's chats are filed, so they keep their folders.
        if (!countBgChats() && currentAccountKey) {
          const fromFile = await cfReadAccountFile(currentAccountKey);
          if (fromFile) {
            cachedData = fromFile;
            cfApplyAccountIdentity(cachedData, currentAccountKey, null);
          }
        }
        // If the data we hold is a different account's (almost no overlap with
        // what we just scraped), start this account fresh so the two never mix.
        if (overlapRatioWithScraped(new Set((message.chats || []).map(c => c.id))) < 0.10) {
          console.log('[BG] Scraped set does not match held data: starting fresh for this account');
          cachedData = { folders: [], categories: cachedData.categories || ['Personal', 'Work', 'Projects'], metadata: cachedData.metadata || {} };
        }
        let unsorted = cachedData.folders.find(f => f.id === 'unsorted');
        if (!unsorted) {
          unsorted = { id: 'unsorted', category: 'Personal', name: 'Unsorted Chats', chats: [] };
          cachedData.folders.push(unsorted);
        }
        // Index every chat we already have by id (across all folders)
        const existingById = new Map();
        cachedData.folders.forEach(f => f.chats?.forEach(c => existingById.set(c.id, c)));

        let newCount = 0;
        let updatedCount = 0;
        let orgTagged = 0;
        for (const incoming of message.chats) {
          const current = existingById.get(incoming.id);
          if (current) {
            // Already organized somewhere: refresh changed metadata in place,
            // but keep the chat's folder, tags, snippet and exported flag
            if (incoming.title && incoming.title !== current.title) { current.title = incoming.title; updatedCount++; }
            if (incoming.date) current.date = incoming.date;
            // A sync compares updatedAt with the export's time to find outdated exports (content/cf-export-run.js)
            if (incoming.updatedAt) current.updatedAt = incoming.updatedAt;
            if (incoming.createdAt) current.createdAt = incoming.createdAt;
            if (incoming.relativeDate) current.relativeDate = incoming.relativeDate;
            if (incoming.url) current.url = incoming.url;
            // A chat's current leaf message id from the listing, compared with its export's mark (content/cf-export-run.js)
            if (incoming.mark) current.mark = incoming.mark;
            // A chat stored before chats carried their organization gets it from the listing
            if (incoming.orgId && !current.orgId) { current.orgId = incoming.orgId; orgTagged++; }
            if (incoming.orgId && incoming.orgId === current.orgId && incoming.orgName) current.orgName = incoming.orgName;
          } else {
            // Genuinely new: drop it into Unsorted and remember it
            unsorted.chats.push(incoming);
            existingById.set(incoming.id, incoming);
            newCount++;
          }
        }
        cfTagChats(cachedData, currentAccountKey);
        console.log('[BG] scrapedChats: received', message.chats.length, ', new:', newCount, ', updated:', updatedCount, ', organization added:', orgTagged);
        console.log('[BG] unsorted folder now has', unsorted.chats.length, 'chats');
        
        // Save to storage first
        await persist();
        console.log('[BG] Saved to chrome.storage.local');

        // Write to the user's folder via the offscreen document. The sync summary reports whether data.js was written.
        const libraryWrite = await syncDataToDisk();
        sendResponse({ success: true, count: newCount, updated: updatedCount, orgTagged, libraryWritten: !!(libraryWrite && libraryWrite.success) });
        break;
      
      case 'updateMetadata':
        if (!cachedData) await loadCachedData();
        if (message.metadata) {
          cachedData.metadata = { ...cachedData.metadata, ...message.metadata };
          await persist();
          console.log('[BG] Metadata updated:', cachedData.metadata);
          // Tell popup to sync
          syncDataToDisk();
        }
        sendResponse({ success: true });
        break;
        
      // A long text comes in parts under its own name. A background from before 1.9.5 refuses that one.
      case 'saveExportInParts':
      case 'saveExport':
        sendResponse(await askFolderWorker(
          { action: 'folderWriteExport', filename: message.filename, content: message.content, part: message.part },
          { success: false, code: 'write' }
        ));
        break;

      // The files saved beside an export (lib/chat-files.js)
      case 'listExportParts':
        sendResponse(await askFolderWorker({ action: 'folderListExportParts', folder: message.folder }, { success: false }));
        break;
      case 'readExportPart':
        sendResponse(await askFolderWorker({ action: 'folderReadExportPart', folder: message.folder, path: message.path, maxBytes: message.maxBytes }, { success: false }));
        break;
      case 'saveExportPart':
        sendResponse(await askFolderWorker({ action: 'folderWriteExportPart', folder: message.folder, path: message.path, text: message.text,
          base64: message.base64, url: message.url, fixExtension: message.fixExtension }, { success: false, code: 'write' }));
        break;

      case 'checkWriteAccess':
        sendResponse(await askFolderWorker({ action: 'folderCheckAccess' }, { success: false }));
        break;

      // The version on GitHub against the running one (lib/update-check.js)
      case 'checkForUpdate':
        sendResponse(await cfCheckForUpdate(message.force === true));
        break;

      case 'openFlagsPage': {
        // Only a browser flag page; the URL itself comes from lib/folder-picker.js
        const url = String(message.url || '');
        if (!/^chrome:\/\/flags\/#[a-z0-9-]+$/.test(url)) {
          sendResponse({ success: false, error: `not a flags page: ${url}` });
          break;
        }
        const tab = await chrome.tabs.create({ url });
        sendResponse({ success: true, tabId: tab.id });
        break;
      }

      // A claude.ai tab read Claude's sidebar groups (content/cf-group-sync.js). The linked folders follow them.
      case 'claudeGroupsRead': {
        if (!(await cfGroupSyncOn())) {
          sendResponse({ success: true, changes: 0, off: true });
          break;
        }
        if (!cachedData) await loadCachedData();
        const changes = await cfTakeGroupsRead(cachedData, currentAccountKey || 'default', message);
        if (changes) {
          cfTagChats(cachedData, currentAccountKey);
          await persist();
          syncDataToDisk();
          await broadcastDataUpdated();
          cfLogActivity('Groups', `Group folders brought in line with Claude's groups: ${changes} change${changes === 1 ? '' : 's'}`);
        }
        sendResponse({ success: true, changes });
        break;
      }

      // The queued group changes of one organization, for the claude.ai tab that writes them (lib/group-pushes.js)
      case 'takeGroupPushes':
        sendResponse({ success: true, ops: (await cfReadGroupPushes()).ops.filter(op => op.orgId === message.orgId) });
        break;

      case 'groupPushesApplied': {
        const dropped = await cfDropGroupPushes(message.seqs);
        if (dropped) cfLogActivity('Groups', `${dropped} group change${dropped === 1 ? '' : 's'} written to Claude's sidebar`);
        sendResponse({ success: true, dropped });
        break;
      }

      case 'folderAccessChanged':
        // Sent by the settings page, the organizer and the Allow on every visit page once access to the folder is allowed
        // (lib/folder-access.js). The offline library is written into that folder after the answer (lib/library-refresh.js).
        cfLogActivity('Folder access', message.folderName ? `Folder access allowed for "${message.folderName}"` : 'Folder access allowed');
        await broadcastToClaudeTabs({ action: 'folderAccessChanged' });
        sendResponse({ success: true });
        await cfWriteLibraryFiles();
        // The chat pages of the exports already in the folder (lib/chat-page-runs.js)
        cfUpdateChatPages('folder access allowed');
        cfResumeCleanRun(['blocked']);
        break;

      // The toolbar popup's pick. The Allow on every visit page opens next and announces the access (lib/setup-tabs.js).
      case 'folderPicked':
        cfSetupState.picked = true;
        cfLogActivity('Folder access', message.folderName ? `Data folder chosen: "${message.folderName}"` : 'Data folder chosen');
        await broadcastToClaudeTabs({ action: 'folderAccessChanged' });
        sendResponse({ success: true });
        break;

      // The setup screen of the toolbar popup clears the Claude Folders tabs before its pick (lib/setup-tabs.js)
      case 'prepareSetupPopup':
        sendResponse(await cfClearTabsForSetup(message.windowId));
        break;

      case 'restoreSetupTabs':
        sendResponse(await cfRestoreSetupTabs());
        break;

      // An Allow in Chrome's prompt with Allow and Don't Allow only (lib/folder-access.js)
      case 'reopenForEveryVisit':
        sendResponse(await cfReopenForEveryVisit());
        break;

      case 'fileImportedChat':
        sendResponse(await fileImportedChat(message.chat, message.folderId, message.folderName, message.category || 'Shared', message.replaces || []));
        break;

      case 'exportChatById':
        sendResponse(await askFolderWorker(
          { action: 'folderExportChatById', chatId: message.chatId, chatTitle: message.chatTitle, orgId: message.orgId },
          { success: false }
        ));
        break;

      case 'getExportedChat':
        sendResponse(await askFolderWorker(
          { action: 'folderReadExport', chatId: message.chatId, chatTitle: message.chatTitle },
          { success: false }
        ));
        break;

      case 'readExportFile':
        sendResponse(await askFolderWorker({ action: 'folderReadExportFile', filename: message.filename, maxBytes: message.maxBytes, from: message.from }, { success: false }));
        break;

      // The organizer's content search brings its index up to date one time slice at a time (lib/search-build.js)
      case 'indexExports':
        sendResponse(await askFolderWorker({ action: 'folderIndexExports', after: typeof message.after === 'string' ? message.after : null }, { success: false }));
        break;

      // A search with quoted text checks the export files its index found, one time slice at a time (lib/search-build.js)
      case 'checkExports':
        sendResponse(await askFolderWorker({ action: 'folderCheckExports', names: message.names, parts: message.parts }, { success: false }));
        break;

      case 'listExports':
        // One directory read for the whole sync, not one message per chat
        sendResponse(await askFolderWorker({ action: 'folderListExports' }, { success: false, files: [] }));
        break;

      // The modified time and format of named exports, for a run's chats with no record in this browser (content/cf-export-check.js)
      case 'exportStamps':
        sendResponse(await askFolderWorker({ action: 'folderExportStamps', names: message.names }, { success: false }));
        break;

      case 'findExport':
        sendResponse(await askFolderWorker({ action: 'folderFindExport', chatId: message.chatId, filename: message.filename || null }, { success: false }));
        break;

      case 'freeExportName':
        sendResponse(await askFolderWorker({ action: 'folderFreeExportName', chatId: message.chatId, filename: message.filename }, { success: false }));
        break;

      case 'helperStatus':
        sendResponse(await helperStatus(message.fresh === true));
        break;

      case 'revealExport':
        sendResponse(await revealWithHelper(message.filename, message.prefix));
        break;

      // Pages compare this with their manifest version (lib/apply-update.js, content/cf-build-check.js)
      case 'backgroundBuild':
        sendResponse({ success: true, build: CF_BACKGROUND_BUILD });
        break;

      // The accounts with folder data (lib/accounts.js). The settings page asks without folders.
      case 'listAccounts':
        sendResponse(await listAccounts(message.withFolders !== false));
        break;

      // Chats an export pass could not read, released to the accounts that hold them (lib/accounts.js)
      case 'releaseForeignChats':
        sendResponse(await releaseForeignChats(message.ids || []));
        break;

      // The settings page's Clear: this login's folders and categories are emptied, its account record stays
      case 'clearFolderData': {
        if (!cachedData) await loadCachedData();
        const account = cachedData.metadata && cachedData.metadata.account;
        cachedData = { folders: [], categories: [], metadata: account ? { account } : {} };
        await persist();
        const written = await syncDataToDisk();
        await broadcastDataUpdated();
        sendResponse({ success: true, accountKey: currentAccountKey, written: !!(written && written.success) });
        break;
      }

      // Ask Claude to Organize opens /new and stores the request under that tab's id (lib/organize-tabs.js).
      // With auto, the tab sends it and opens the answer for applying (content/cf-organize-auto.js).
      case 'startOrganizePrompt':
        sendResponse(await cfStartOrganizeTab(message.prompt, message.auto));
        break;

      case 'getOrganizePrompt':
        sendResponse(await cfOrganizePromptFor(sender.tab && sender.tab.id));
        break;

      case 'organizePromptPasted':
        await cfForgetOrganizePrompt(sender.tab && sender.tab.id);
        sendResponse({ success: true });
        break;

      // An organizer row or menu item without an address runs in a new claude.ai tab (content/cf-shell-replay.js)
      case 'runShellItem':
        sendResponse({ success: true, tabId: await cfOpenTabWithHandoff('shell', message.request, CF_SHELL_ADDRESS_PAGE) });
        break;

      // Clicking the organizer's import button opens the import dialog in a new claude.ai tab (content/cf-import-dialog.js)
      case 'openImportDialog':
        sendResponse({ success: true, tabId: await cfOpenTabWithHandoff('import', { accountKey: message.accountKey || null }, 'https://claude.ai/new') });
        break;

      // The content script of a tab opened for a shell item or the import dialog asks for its request once, on load
      // (content/cf-tab-request.js)
      case 'takeTabRequest':
        sendResponse({ success: true, handoff: await cfTakeHandoff(sender.tab && sender.tab.id, ['shell', 'import']) });
        break;

      case 'openSettings':
        await chrome.runtime.openOptionsPage();
        sendResponse({ success: true });
        break;

      case 'checkExportExists':
        sendResponse(await askFolderWorker(
          { action: 'folderCheckExportExists', chatId: message.chatId, chatTitle: message.chatTitle },
          { success: false, exists: false }
        ));
        break;

      case 'openOrganizer':
        let url = chrome.runtime.getURL('organizer/index.html');
        if (message.folderId) url += `?folder=${message.folderId}`;
        await chrome.tabs.create({ url });
        sendResponse({ success: true });
        break;
        
      // A sync or a folder export runs in a claude.ai tab (lib/claude-tab.js)
      case 'startAutoScrape':
        // force: the popup's forced resync reads every page and writes every export again
        sendResponse(await cfStartRunInClaudeTab({ action: 'startScrape', force: message.force === true }));
        break;

      case 'startFolderExport':
        sendResponse(await cfStartRunInClaudeTab({ action: 'startBulkExport', chats: message.chats || [], title: message.title || 'Exporting chats' }));
        break;

      default:
        sendResponse({ error: 'Unknown action: ' + message.action });
    }
  } catch (error) {
    console.log('[BG] Error:', error.message);
    sendResponse({ error: error.message });
  }
}