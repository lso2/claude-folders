// lib/folder-ops.js
// Runs one data-folder operation for the service worker, in the extension page that performs it.
// Loaded by the offscreen document, which answers the service worker's folder requests (lib/folder-worker.js).
// Globals: runFolderOp, getOrgId, handleExportChatById, writeChatExport, findExportFile, exportFileFound
// Depends on: lib/chat-markdown.js, lib/handle-storage.js, lib/data-file.js, lib/account-files.js,
//             lib/export-files.js, lib/cowork-api.js, lib/cowork-export.js, lib/search-build.js
// Notes: docs/notes/lib/folder-ops.js.md

// Returns null for an action this file does not perform
async function runFolderOp(request) {
  switch (request.action) {
    case 'folderWriteExport':
      return writeExportFileChecked(request.filename, request.content);
    // refusal is null with access granted, and otherwise names what is missing (lib/handle-storage.js)
    case 'folderCheckAccess':
      return cfFolderState();
    case 'folderListExports':
      try {
        return { success: true, files: await listExportedChats() };
      } catch (err) {
        return { success: false, files: [], error: `${err.name}: ${err.message}` };
      }
    case 'folderReadExport':
      return readExportFileChecked(generateExportFilename(request.chatId, request.chatTitle));
    // A bare .md filename, the form folderListExports returns
    case 'folderReadExportFile': {
      const name = String(request.filename || '');
      if (!/^[^\\/]+\.md$/.test(name)) return { success: false, error: `not an export filename: ${name}` };
      return readExportFileChecked(name, request.maxBytes);
    }
    case 'folderCheckExportExists':
      return { success: true, exists: await checkExportExists(generateExportFilename(request.chatId, request.chatTitle)) };
    case 'folderFindExport':
      return findExportFile(request.chatId, request.filename);
    // Modified time and format of named exports, for a run's chats with no record in this browser (content/cf-export-check.js)
    case 'folderExportStamps': {
      const names = Array.isArray(request.names) ? request.names : [];
      const badName = names.find(name => typeof name !== 'string' || !/^[^\\/]+\.md$/.test(name));
      if (badName !== undefined) return { success: false, error: `not an export filename: ${badName}` };
      return readExportStamps(names);
    }
    // The offscreen document has no chrome.storage. The request carries the data and its account.
    case 'folderSyncToDisk': {
      if (!request.data || !request.data.folders) return { success: false, error: 'The sync request carried no folder data' };
      return { success: await writeDataFile(request.data, request.accountKey, request.buttonColor || null) };
    }
    case 'folderExportChatById':
      return handleExportChatById(request.chatId, request.chatTitle, request.orgId);
    case 'folderReadAccountFiles':
      return readAccountFiles(request.known || null);
    case 'folderRetireAccountFile':
      return retireAccountFile(request.key, request.uuid);
    // The library page and its files, written again after the extension is updated or reloaded (lib/library-refresh.js)
    case 'folderRefreshLibrary': {
      const refusal = cfAccessRefusal(await checkFolderAccess());
      return refusal || refreshLibraryFiles(await loadFolderHandle());
    }
    // One time slice of the content search index (lib/search-build.js)
    case 'folderIndexExports':
      return cfIndexExportsStep(typeof request.after === 'string' ? request.after : null);
    // One time slice of a search's check of export files for its parts (lib/search-build.js)
    case 'folderCheckExports': {
      const names = Array.isArray(request.names) ? request.names : [];
      const parts = Array.isArray(request.parts) ? request.parts : [];
      const badName = names.find(name => typeof name !== 'string' || !/^[^\\/]+\.md$/.test(name));
      if (badName !== undefined) return { success: false, error: `not an export filename: ${badName}` };
      if (!parts.length || parts.some(part => typeof part !== 'string' || !part)) return { success: false, error: 'the check carried no search parts' };
      return cfCheckExportsStep(names, parts);
    }
    default:
      return null;
  }
}

// The page-side exporter stores the active org id; extension pages have no claude.ai cookies to read
async function getOrgId() {
  try {
    const result = await chrome.storage.local.get('activeOrgId');
    if (result.activeOrgId) return result.activeOrgId;
  } catch (e) {}
  return null;
}

async function handleExportChatById(chatId, chatTitle, ownerOrgId) {
  const orgId = ownerOrgId || await getOrgId();
  // Without an organization the Cowork endpoints answer for the active one
  if (isCoworkSessionId(chatId)) {
    const result = await exportCoworkSession(chatId, chatTitle, orgId);
    return result.success ? writeChatExport(chatId, result.filename, result.markdown, result.mark, result.sourceUpdatedAt) : result;
  }
  if (!orgId) return { success: false, error: 'No active org id - open claude.ai and sync once first' };
  const response = await fetch(`https://claude.ai/api/organizations/${orgId}/chat_conversations/${chatId}?tree=True&rendering_mode=messages&render_all_tools=true`, {
    credentials: 'include'
  });
  if (!response.ok) {
    return { success: false, error: response.status === 404 ? `not found under organization ${String(orgId).slice(-6)}` : `HTTP ${response.status}` };
  }
  const data = await response.json();
  data.chat_messages = currentBranchMessages(data);
  return writeChatExport(chatId, generateExportFilename(chatId, chatTitle), convertToMarkdown(data, chatTitle, chatId),
    data.current_leaf_message_uuid || null, data.updated_at || null);
}

// The offscreen writer has no chrome.storage. The page that asked records the export
// from the chatId, filename and mark in the result (lib/export-state.js).
async function writeChatExport(chatId, filename, markdown, mark, sourceUpdatedAt) {
  const existing = await findExportFile(chatId);
  if (!existing.success) return existing;
  filename = existing.filename || filename;
  const written = await writeExportFileChecked(filename, markdown);
  return written.success ? { ...written, chatId, mark: mark || null, sourceUpdatedAt: sourceUpdatedAt || null } : written;
}

// The export of one conversation in chats/. The file named in its record is opened directly. Without that file, the
// folder is listed for the most recently written file with the conversation's id prefix: older copies from earlier
// titles and exporters keep the same prefix.
async function findExportFile(chatId, filename) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  try {
    const handle = await loadFolderHandle();
    let chatsFolder;
    try {
      chatsFolder = await handle.getDirectoryHandle('chats', { create: false });
    } catch (e) {
      if (e.name === 'NotFoundError') return { success: true, filename: null };
      throw e;
    }
    const prefix = exportIdPrefix(chatId).toLowerCase();
    if (filename && exportPrefixOfFilename(filename) === prefix) {
      try {
        const found = await exportFileFound(await chatsFolder.getFileHandle(filename), chatId);
        if (found) return found;
      } catch (e) {
        // getFileHandle throws TypeError for a name that is not a valid file name
        if (e.name !== 'NotFoundError' && e.name !== 'TypeError') throw e;
      }
    }
    let newest = null;
    for await (const entry of chatsFolder.values()) {
      if (entry.kind !== 'file' || exportPrefixOfFilename(entry.name) !== prefix) continue;
      const found = await exportFileFound(entry, chatId);
      if (found && (!newest || Date.parse(found.lastModified) > Date.parse(newest.lastModified))) newest = found;
    }
    return newest || { success: true, filename: null };
  } catch (err) {
    return { success: false, code: 'read', error: `${err.name}: ${err.message}` };
  }
}

// format is the file's EXPORT_FORMAT read from its start (lib/chat-markdown.js exportFormatOfText)
async function exportFileFound(entry, chatId) {
  const file = await entry.getFile();
  if (exportSourceId(await file.slice(0, EXPORT_HEAD_BYTES).text()) !== String(chatId)) return null;
  const format = exportFormatOfText(await file.slice(0, EXPORT_HEAD_BYTES).text());
  return { success: true, filename: entry.name, lastModified: new Date(file.lastModified).toISOString(), format };
}
