// standalone/library-host.js
// Connects the shared organizer modules to the library's chats folder, read from disk. organizer/organizer-host.js has the same names.
// Globals: CF_HOST_MISSING_EXPORT, cfHostChatMenu, cfHostExportFolder, cfHostImportAccount, cfHostListAccounts,
//          cfHostReadAccountView, cfHostStoreAccountView, cfHostExportedChats, cfHostOpenChat, cfHostLoadChat, libraryViewHost,
//          cfHostMissingExport, libraryReadRefusal, cfHostIndexStep, cfHostCheckExports, cfHostReadExport, cfHostExportFileUrl,
//          cfHostExportChat, cfHostHelperReady, cfHostRevealExport, cfHostOpenFolderAccess
// Depends on: library-files.js, search-index.js (cfIndexChatsStep), search-check.js (cfCheckChatsStep), chat-markdown.js
//             (exportIdPrefix), page-dialog.js (cfPageAlert), app.js (renderLibraryAccess, libraryAccessWords), chat-view.js
//             (showChatView, reloadChatView), data.js (claudeFoldersData), account-file-list.js, account-entries.js,
//             account-view.js (cfParseAccountView), library-store.js, storage-keys.js
// Notes: docs/notes/standalone/library-host.js.md

// A chat with no file in the chats folder has nothing to show offline
const CF_HOST_MISSING_EXPORT = { label: 'NO EXPORT', title: 'No offline version available' };

// The library changes no folder: its folders have no move and remove menu and no Export folder button
const cfHostChatMenu = null;
const cfHostExportFolder = null;
// Importing from another account needs claude.ai
const cfHostImportAccount = null;

// data.js holds the login the extension saved last. The other accounts are the data.<account key>.json files of the
// library folder, read once reading it is allowed. Returns { current, accounts, folderError }, as the organizer's does.
async function cfHostListAccounts() {
  const own = (typeof claudeFoldersData !== 'undefined' && claudeFoldersData) || {};
  const ownUuid = own.metadata && own.metadata.account && own.metadata.account.uuid;
  let files = [];
  let folderError = null;
  try {
    if (await libraryAccessState() === 'granted') files = (await cfListAccountFiles(libraryHandle, null)).filter(f => f.data);
  } catch (e) {
    folderError = `${e.name}: ${e.message}`;
  }
  const uuidOf = f => f.data.metadata && f.data.metadata.account && f.data.metadata.account.uuid;
  const ownFile = ownUuid ? files.find(f => uuidOf(f) === ownUuid) : null;
  const current = ownFile ? ownFile.key : 'library';
  const idsByKey = new Map();
  const idsOf = data => new Set(((data && data.folders) || []).flatMap(f => (f.chats || []).map(c => c.id)));
  let entries = files.filter(f => f.key !== current).map(f => {
    idsByKey.set(f.key, idsOf(f.data));
    const entry = cfAccountEntry(f.key, f.data, 'data folder', f.name, current);
    entry.lastModified = f.lastModified;
    entry.folders = cfSlimFolders(f.data.folders);
    return entry;
  });
  idsByKey.set(current, idsOf(own));
  entries.push(cfAccountEntry(current, own, 'data.js', ownFile ? ownFile.name : null, current));
  entries = entries.filter(e => !cfIsLegacyCopy(e, idsByKey, entries));
  entries = cfOneEntryPerLogin(entries);
  entries.sort((a, b) => (b.current - a.current) || (b.chatCount - a.chatCount));
  return { current, accounts: entries, folderError };
}

// The account view stored in this page, else All accounts
async function cfHostReadAccountView(accountKey) {
  try {
    const view = await cfStoreGet(ACCOUNT_VIEW_KEY_PREFIX + accountKey);
    if (cfParseAccountView(view)) return view;
  } catch (e) {
    console.log('[LIBRARY] The account view was not read:', e.message);
  }
  return 'all';
}

async function cfHostStoreAccountView(accountKey, view) {
  try {
    await cfStoreSet(ACCOUNT_VIEW_KEY_PREFIX + accountKey, view);
  } catch (e) {
    console.log('[LIBRARY] The account view was not stored:', e.message);
  }
}

// The id prefixes of the files in the chats folder, and of the chats embedded in a data.js written before 1.4.0.
// Sort by Export date uses the files' modification times, read by the search index. listed: the chats folder was read.
async function cfHostExportedChats() {
  const prefixes = new Set();
  let listed = false;
  try {
    if (await libraryAccessState() === 'granted') {
      await libraryListExports();
      libraryExports.forEach((name, prefix) => prefixes.add(prefix));
      listed = true;
    }
  } catch (e) {
    console.log('[LIBRARY] The chats folder was not listed:', e.message);
  }
  const embedded = (typeof claudeFoldersData !== 'undefined' && claudeFoldersData.content) || {};
  Object.keys(embedded).forEach(id => prefixes.add(exportIdPrefix(id).toLowerCase()));
  return { prefixes, exportedAt: new Map(), listed };
}

// View offline shows the chat in this page (chat-view.js). The address holds the chat's id, and reloading shows it again.
function cfHostOpenChat(chatId, title) {
  showChatView(chatId, title);
}

// { markdown, host, file } for the chat view, or { heading, text, action } for the note in the chat's place. A visit that
// may not read the library folder gets the folder's access step there, and clicking its button shows the chat.
async function cfHostLoadChat(chatId, title) {
  // A data.js written by an older build holds the chat texts itself, without their files
  const embedded = (typeof claudeFoldersData !== 'undefined') && claudeFoldersData.content;
  if (embedded && embedded[chatId]) return { markdown: embedded[chatId], host: null };
  const state = await libraryAccessState();
  if (state !== 'granted') {
    const words = libraryAccessWords(state);
    const allow = async () => { await cfHostOpenFolderAccess(); reloadChatView(); };
    return { heading: title || 'Chat not opened', text: words.text, action: words.label ? { label: words.label, run: allow } : null };
  }
  let content = null;
  let name = null;
  try {
    await libraryListExports();
    name = libraryExportName(chatId);
    content = await libraryReadExport(chatId);
  } catch (e) {
    console.log('[LIBRARY] Export not read:', chatId, e.name, e.message);
    return { heading: 'Chat not opened', text: 'This chat\'s export can\'t be read right now.', action: { label: 'Try again', run: reloadChatView } };
  }
  if (!content) return { heading: 'No export yet', text: 'This chat has no file in the chats folder yet. A sync in the Claude Folders extension exports it.' };
  return { markdown: content, host: libraryViewHost(name), file: { text: `chats/${name}`, href: cfHostExportFileUrl(name) } };
}

// The chat view's reader of chats/<export name>_files (lib/export-page.js cfShowExportPage)
function libraryViewHost(exportName) {
  return {
    folder: exportName.replace(/\.md$/i, '') + '_files',
    maxBytes: Infinity,
    async readFile(path) {
      try {
        const file = await libraryReadExportPart(exportName, path);
        return file ? { blob: file } : { code: 'missing' };
      } catch (e) {
        console.log('[LIBRARY] File not read:', path, e.name, e.message);
        return { code: 'read' };
      }
    },
    async listFiles() {
      try {
        return await libraryListExportParts(exportName);
      } catch (e) {
        console.log('[LIBRARY] Files folder not listed:', e.name, e.message);
        return null;
      }
    }
  };
}

// A page opened from disk cannot export. Resolves false: the chat still has no file.
async function cfHostMissingExport() {
  cfPageAlert('No export yet', 'This chat has no file in the chats folder yet. A sync in the Claude Folders extension exports it.');
  return false;
}

// The failure of a read of the chats folder on a visit that may not read it, or null on a visit that may
async function libraryReadRefusal() {
  const state = await libraryAccessState();
  if (state === 'granted') return null;
  return { success: false, code: state === 'unsupported' ? 'unsupported' : 'permission', error: state === 'unsupported'
    ? 'This browser cannot read the chats folder from a page opened from disk'
    : 'Reading the library folder is not allowed on this visit' };
}

// One time slice of the content search index, read from the chats folder this visit may read
async function cfHostIndexStep(after) {
  const refusal = await libraryReadRefusal();
  if (refusal) return refusal;
  try {
    return await cfIndexChatsStep(await libraryChatsFolder(), after);
  } catch (e) {
    return { success: false, code: 'read', error: `${e.name}: ${e.message}` };
  }
}

// One time slice of a search's check of export files for its parts (search-check.js)
async function cfHostCheckExports(names, parts) {
  const refusal = await libraryReadRefusal();
  if (refusal) return refusal;
  try {
    return await cfCheckChatsStep(await libraryChatsFolder(), names, parts);
  } catch (e) {
    return { success: false, code: 'read', error: `${e.name}: ${e.message}` };
  }
}

async function cfHostReadExport(filename) {
  try {
    const folder = await libraryChatsFolder();
    return { success: true, content: await (await (await folder.getFileHandle(filename)).getFile()).text() };
  } catch (e) {
    return { success: false, error: `${e.name}: ${e.message}` };
  }
}

// The library page is in the data folder, and an export is the file chats/<name> beside it
function cfHostExportFileUrl(filename) {
  return 'chats/' + encodeURIComponent(filename);
}

// A page opened from disk cannot export: its search rows have no Download
const cfHostExportChat = null;

// A page opened from disk cannot reach Claude Folders Helper, and its rows have no Show in folder
async function cfHostHelperReady() {
  return false;
}
const cfHostRevealExport = null;

// Runs when Choose folder or Allow reading is clicked: in the bar above the search, in the search's Chats list and in a
// chat's place. A canceled folder dialog shows nothing. Any other failure is logged with its reason, and a dialog asks
// the person to try again.
async function cfHostOpenFolderAccess() {
  try {
    await libraryOpenFolder();
  } catch (e) {
    if (e.name !== 'AbortError') {
      console.log('[LIBRARY] The library folder was not opened:', e.name, e.message);
      cfPageAlert('Library folder not opened', 'The folder couldn\'t be opened right now. Please try again.');
    }
  }
  // The chat view reads the exports again once this resolves (cfHostLoadChat)
  await renderLibraryAccess();
}
