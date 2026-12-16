// lib/export-files.js
// Reads and writes markdown exports in the chats/ subfolder of the data folder.
// Loaded by the popup, the organizer, the settings page and the offscreen writer.
// Globals: EXPORT_HEAD_BYTES, writeExportFileChecked, writeExportFile, checkExportExists, listExportedChats,
//          readExportStamps, readExportFileChecked, readExportFile
// Depends on: lib/handle-storage.js (loadFolderHandle, checkFolderAccess, cfAccessRefusal),
//             lib/chat-markdown.js (exportFormatOfText, exportSourceId)
// Notes: docs/notes/lib/export-files.js.md

// Writes one export and returns the real outcome: the folder state when access is
// missing, or the exception name and message when the write itself fails
async function writeExportFileChecked(filename, content) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  try {
    const handle = await loadFolderHandle();
    const chatsFolder = await handle.getDirectoryHandle('chats', { create: true });
    const fileHandle = await chatsFolder.getFileHandle(filename, { create: true });
    const existing = await fileHandle.getFile();
    if (existing.size) {
      const before = exportSourceId(await existing.slice(0, 4096).text());
      const after = exportSourceId(String(content).slice(0, 4096));
      if (!before || !after || before !== after) {
        return { success: false, code: 'identity', stage: 'export.write.identity', error: '[identity at export.write.identity] Existing export belongs to another source or has no verifiable source ID' };
      }
    }
    const writable = await fileHandle.createWritable();
    await writable.write(content);
    await writable.close();
    return { success: true, filename };
  } catch (err) {
    return { success: false, code: 'write', error: `${err.name}: ${err.message}` };
  }
}

async function writeExportFile(filename, content) {
  const result = await writeExportFileChecked(filename, content);
  if (!result.success) console.log('[STORAGE] Export write failed:', filename, result.error);
  return result.success;
}

/**
 * Check if a chat has been exported (file exists)
 * @param {string} filename - Filename to check
 * @returns {Promise<boolean>}
 */
async function checkExportExists(filename) {
  try {
    const handle = await loadFolderHandle();
    if (!handle) return false;
    
    const chatsFolder = await handle.getDirectoryHandle('chats', { create: false });
    await chatsFolder.getFileHandle(filename);
    return true;
  } catch (e) {
    return false;
  }
}

// The .md file names in chats/. No data folder or no chats folder lists none. Any other failure throws.
async function listExportedChats() {
  const handle = await loadFolderHandle();
  if (!handle) return [];
  let chatsFolder;
  try {
    chatsFolder = await handle.getDirectoryHandle('chats', { create: false });
  } catch (e) {
    if (e.name === 'NotFoundError') return [];
    throw e;
  }
  const files = [];
  for await (const entry of chatsFolder.values()) {
    if (entry.kind === 'file' && entry.name.endsWith('.md')) files.push(entry.name);
  }
  return files;
}

// The start of an export read for its format: the header and the first message heading fit in it
const EXPORT_HEAD_BYTES = 4096;

// Each named export's modified time and format: { success, stamps, unread }. stamps: { [name]: { lastModified, format } },
// format from exportFormatOfText. unread: { [name]: the exception that stopped that file's read }.
async function readExportStamps(names) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  let chatsFolder;
  try {
    chatsFolder = await (await loadFolderHandle()).getDirectoryHandle('chats', { create: false });
  } catch (err) {
    return { success: false, error: `${err.name}: ${err.message}` };
  }
  const stamps = {};
  const unread = {};
  for (const name of names) {
    try {
      const file = await (await chatsFolder.getFileHandle(name)).getFile();
      const format = exportFormatOfText(await file.slice(0, EXPORT_HEAD_BYTES).text());
      stamps[name] = { lastModified: new Date(file.lastModified).toISOString(), format };
    } catch (err) {
      unread[name] = `${err.name}: ${err.message}`;
    }
  }
  return { success: true, stamps, unread };
}

// The file's text, or its first maxBytes when given, or the exception that stopped the read
async function readExportFileChecked(filename, maxBytes) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  try {
    const handle = await loadFolderHandle();
    const chatsFolder = await handle.getDirectoryHandle('chats', { create: false });
    const file = await (await chatsFolder.getFileHandle(filename)).getFile();
    return { success: true, content: await (maxBytes ? file.slice(0, maxBytes) : file).text() };
  } catch (err) {
    return { success: false, error: `${err.name}: ${err.message}` };
  }
}

// The file's text, or null when it cannot be read
async function readExportFile(filename, maxBytes) {
  const result = await readExportFileChecked(filename, maxBytes);
  return result.success ? result.content : null;
}
