// lib/folder-ops.js
// Runs one data-folder operation for the service worker, in the extension page that performs it.
// Loaded by the offscreen document, which answers the service worker's folder requests (lib/folder-worker.js).
// Globals: CF_PART_NAME, CF_PART_WRITER, cfPartPathOk, runFolderOp, getOrgId, handleExportChatById, writeChatExport,
//          findExportFile, exportFileFound, freeExportName, cfCleanedExport
// Depends on: lib/chat-markdown.js, lib/file-names.js, lib/file-refs.js, lib/chat-files.js, lib/file-save.js,
//             lib/handle-storage.js, lib/data-file.js, lib/account-files.js, lib/export-files.js, lib/cowork-api.js,
//             lib/cowork-export.js, lib/search-build.js, lib/chat-page-write.js, lib/chat-page-backfill.js,
//             lib/clean-export.js, lib/clean-files.js, lib/long-text.js (cfTakeText)
// Notes: docs/notes/lib/folder-ops.js.md

// One name in a files folder path: no separator, reserved character or dot name
const CF_PART_NAME = /^(?!\.{1,2}$)[^<>:"/\\|?*\u0000-\u001f]+$/;
// The files folder of the offscreen document's own exports, written here
const CF_PART_WRITER = { list: listExportPartsChecked, write: writeExportPartChecked };

// A files folder ends in _files, and every name of the path in it is a file name
function cfPartPathOk(folder, path) {
  return CF_PART_NAME.test(String(folder || '')) && String(folder).endsWith(CF_FILES_SUFFIX) &&
    String(path || '').split('/').every(part => CF_PART_NAME.test(part));
}

// The export's text cleaned with the settings that came with the request (lib/folder-worker.js). null settings leave it as it is.
function cfCleanedExport(markdown, clean) {
  return clean && typeof markdown === 'string' ? cfCleanExport(markdown, cfCleanRules(clean)) : markdown;
}

// Returns null for an action this file does not perform
async function runFolderOp(request) {
  switch (request.action) {
    // The files saved beside an export (lib/chat-files.js), in chats/<export name>_files
    case 'folderListExportParts':
      if (!cfPartPathOk(request.folder, 'x')) return { success: false, error: `not a files folder: ${request.folder}` };
      return listExportPartsChecked(request.folder);
    case 'folderReadExportPart':
      if (!cfPartPathOk(request.folder, request.path)) return { success: false, error: `not a files folder path: ${request.folder}/${request.path}` };
      return readExportPartChecked(request.folder, request.path, request.maxBytes);
    case 'folderWriteExportPart':
      if (!cfPartPathOk(request.folder, request.path)) return { success: false, error: `not a files folder path: ${request.folder}/${request.path}` };
      return writeExportPartChecked(request.folder, request.path, { text: request.text, base64: request.base64, url: request.url, fixExtension: request.fixExtension === true });
    // The export file, then its chat page from the same text (lib/chat-page-write.js). A long text comes in parts.
    case 'folderWriteExport': {
      const text = cfTakeText(request.content, request.part);
      return text === null ? { success: true } : cfWriteExportWithPage(request.filename, cfCleanedExport(text, request.clean));
    }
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
      return readExportFileChecked(name, request.maxBytes, request.from);
    }
    case 'folderCheckExportExists':
      return { success: true, exists: await checkExportExists(generateExportFilename(request.chatId, request.chatTitle)) };
    case 'folderFindExport':
      return findExportFile(request.chatId, request.filename);
    case 'folderFreeExportName':
      return freeExportName(request.chatId, request.filename);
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
      return handleExportChatById(request.chatId, request.chatTitle, request.orgId, request.clean);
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
    // One time slice of the chat pages written for the exports already in chats/ (lib/chat-page-backfill.js)
    case 'folderWriteChatPages':
      return cfChatPagesStep(typeof request.after === 'string' ? request.after : null);
    // One time slice of the cleanup of the exports already in chats/ (lib/clean-files.js)
    case 'folderCleanExports':
      return cfCleanExportsStep(typeof request.after === 'string' ? request.after : null, request.clean || null);
    case 'folderHaltClean':
      return cfHaltCleanStep();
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

async function handleExportChatById(chatId, chatTitle, ownerOrgId, clean) {
  const orgId = ownerOrgId || await getOrgId();
  // Without an organization the Cowork endpoints answer for the active one
  if (isCoworkSessionId(chatId)) {
    const result = await exportCoworkSession(chatId, chatTitle, orgId);
    return result.success ? writeChatExport(chatId, result.filename, result.markdown, result.mark, result.files, result.sourceUpdatedAt, clean) : result;
  }
  if (!orgId) return { success: false, error: 'No active organization id: no sync has recorded one yet' };
  const response = await fetch(`https://claude.ai/api/organizations/${orgId}/chat_conversations/${chatId}?tree=True&rendering_mode=messages&render_all_tools=true`, {
    credentials: 'include'
  });
  if (!response.ok) {
    return { success: false, error: response.status === 404 ? `not found under organization ${String(orgId).slice(-6)}` : `HTTP ${response.status}` };
  }
  const data = await response.json();
  data.chat_messages = currentBranchMessages(data);
  return writeChatExport(chatId, generateExportFilename(chatId, chatTitle), convertToMarkdown(data, chatTitle, chatId),
    data.current_leaf_message_uuid || null, await cfChatFileItems(data, orgId), data.updated_at || null, clean);
}

// The export's files are saved first, and its header names them (lib/chat-files.js). The offscreen writer has no
// chrome.storage: the page that asked records the export from the chatId, filename, mark, format and sourceUpdatedAt in the result
// (lib/export-state.js). A file not saved gives the format before EXPORT_FORMAT, and the next sync exports the chat again.
async function writeChatExport(chatId, builtName, markdown, mark, items, sourceUpdatedAt, clean) {
  // A chat renamed since its last export is written over its own file
  const own = await findExportFile(chatId);
  if (!own.success) return own;
  const target = own.filename ? own : await freeExportName(chatId, builtName);
  if (!target.success) return target;
  const filename = target.filename;
  const files = await cfSaveFileItems(filename, items || [], CF_PART_WRITER);
  const linked = cfResolveFileRefs(markdown, files.folder, files.saved);
  const written = await cfWriteExportWithPage(filename, cfCleanedExport(cfWithFilesLine(linked, cfFilesLine(files)), clean));
  const format = files.failed.length || files.unlisted ? EXPORT_FORMAT - 1 : EXPORT_FORMAT;
  return written.success ? { ...written, chatId, mark: mark || null, format, sourceUpdatedAt: sourceUpdatedAt || null } : written;
}

// The export of one conversation in chats/. The file named in its record is opened directly. Without that file, the
// folder is listed for the most recently written file with the conversation's id prefix: older copies from earlier
// titles and exporters keep the same prefix. A file with another chat's id in its header is passed over. Only .md files are exports: each chat page has its export's prefix too.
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
    const isExport = (name) => String(name).endsWith('.md') && exportPrefixOfFilename(name) === prefix;
    if (filename && isExport(filename)) {
      try {
        const found = await exportFileFound(await chatsFolder.getFileHandle(filename));
        if (exportIsOf(found.id, chatId)) return found;
      } catch (e) {
        // getFileHandle throws TypeError for a name that is not a valid file name
        if (e.name !== 'NotFoundError' && e.name !== 'TypeError') throw e;
      }
    }
    let newest = null;
    for await (const entry of chatsFolder.values()) {
      if (entry.kind !== 'file' || !isExport(entry.name)) continue;
      const found = await exportFileFound(entry);
      if (exportIsOf(found.id, chatId) && (!newest || found.lastModified > newest.lastModified)) newest = found;
    }
    return newest || { success: true, filename: null };
  } catch (err) {
    return { success: false, code: 'read', error: `${err.name}: ${err.message}` };
  }
}

// The name a chat's export is written to: { success, filename }. builtName is used unless that file has another chat's
// id in its header. The first free name with -2, -3 before .md is used then.
async function freeExportName(chatId, builtName) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  try {
    const chatsFolder = await (await loadFolderHandle()).getDirectoryHandle('chats', { create: true });
    for (let n = 1; ; n++) {
      const filename = n === 1 ? builtName : builtName.replace(/\.md$/, `-${n}.md`);
      let entry = null;
      try {
        entry = await chatsFolder.getFileHandle(filename);
      } catch (e) {
        if (e.name === 'NotFoundError') return { success: true, filename };
        throw e;
      }
      if (exportIsOf((await exportFileFound(entry)).id, chatId)) return { success: true, filename };
    }
  } catch (err) {
    return { success: false, code: 'read', error: `${err.name}: ${err.message}` };
  }
}

// format is the file's EXPORT_FORMAT and id its chat's id, both read from its start (lib/chat-markdown.js)
async function exportFileFound(entry) {
  const file = await entry.getFile();
  const head = await file.slice(0, EXPORT_HEAD_BYTES).text();
  return { success: true, filename: entry.name, lastModified: exportSavedAt(head, file.lastModified), format: exportFormatOfText(head), id: exportSourceId(head) };
}
