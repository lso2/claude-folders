// lib/export-files.js
// Reads and writes markdown exports in the chats/ subfolder of the data folder, and the files saved beside them.
// Loaded by the popup, the organizer, the settings page and the offscreen writer.
// Globals: EXPORT_HEAD_BYTES, writeExportFileChecked, writeExportFile, checkExportExists, listExportedChats,
//          readExportStamps, readExportFileChecked, readExportFile, cfBytesOfBase64, cfFilesFolderHandle,
//          listExportPartsChecked, readExportPartChecked, writeExportPartChecked
// Depends on: lib/handle-storage.js (loadFolderHandle, checkFolderAccess, cfAccessRefusal),
//             lib/chat-markdown.js (exportFormatOfText, exportSourceId, exportSavedAt), lib/file-names.js (CF_MIME_EXT, CF_FILES_SUFFIX, CF_SWAP_FILE_NAME,
//             called at run time), lib/long-text.js (cfTextPartEnd, in the offscreen writer)
// Notes: docs/notes/lib/export-files.js.md

// Writes one export and returns the real outcome: the folder state when access is
// missing, or the exception name and message when the write itself fails. A file with another chat's id in its header
// is left as it is, and the answer has the code 'identity'.
async function writeExportFileChecked(filename, content) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  try {
    const handle = await loadFolderHandle();
    const chatsFolder = await handle.getDirectoryHandle('chats', { create: true });
    const fileHandle = await chatsFolder.getFileHandle(filename, { create: true });
    const before = exportSourceId(await (await fileHandle.getFile()).slice(0, EXPORT_HEAD_BYTES).text());
    const after = exportSourceId(String(content).slice(0, EXPORT_HEAD_BYTES));
    if (before && after && before !== after) return { success: false, code: 'identity', error: `${filename} has the id ${before}, and the export has the id ${after}` };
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

// Each named export's saved time (exportSavedAt), format and chat id: { success, stamps, unread }. stamps: { [name]: { lastModified,
// format, id } }, format from exportFormatOfText and id from exportSourceId. unread: { [name]: the exception that stopped that file's read }.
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
      const head = await file.slice(0, EXPORT_HEAD_BYTES).text();
      stamps[name] = { lastModified: exportSavedAt(head, file.lastModified), format: exportFormatOfText(head), id: exportSourceId(head) };
    } catch (err) {
      unread[name] = `${err.name}: ${err.message}`;
    }
  }
  return { success: true, stamps, unread };
}

// The file's text, or its first maxBytes when given, or the exception that stopped the read. With from, the part of the
// text that starts at that byte (lib/long-text.js): next is where the next part starts, or null after the last one.
async function readExportFileChecked(filename, maxBytes, from) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  try {
    const handle = await loadFolderHandle();
    const chatsFolder = await handle.getDirectoryHandle('chats', { create: false });
    const file = await (await chatsFolder.getFileHandle(filename)).getFile();
    if (Number.isFinite(from)) {
      const end = await cfTextPartEnd(file, from);
      const text = new TextDecoder('utf-8', { ignoreBOM: from > 0 }).decode(await file.slice(from, end).arrayBuffer());
      return { success: true, content: text, next: end < file.size ? end : null, writtenAt: file.lastModified };
    }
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

function cfBytesOfBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// The handle of chats/<folder>, made when create is true. null when it is missing and create is false.
async function cfFilesFolderHandle(folder, create) {
  const chats = await (await loadFolderHandle()).getDirectoryHandle('chats', { create });
  try {
    return await chats.getDirectoryHandle(folder, { create });
  } catch (e) {
    if (e.name === 'NotFoundError') return null;
    throw e;
  }
}

// { success, files: { [path]: { size, lastModified } } } for every file under chats/<folder>, paths joined with /
async function listExportPartsChecked(folder) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  const files = {};
  try {
    const top = await cfFilesFolderHandle(folder, false);
    const walk = async (dir, prefix) => {
      for await (const entry of dir.values()) {
        if (entry.kind === 'directory') await walk(entry, `${prefix}${entry.name}/`);
        else if (!CF_SWAP_FILE_NAME.test(entry.name)) {
          const file = await entry.getFile();
          files[prefix + entry.name] = { size: file.size, lastModified: file.lastModified };
        }
      }
    };
    if (top) await walk(top, '');
    return { success: true, files };
  } catch (err) {
    return { success: false, code: 'read', error: `${err.name}: ${err.message}` };
  }
}

// { success, base64, type, size } for the file at chats/<folder>/<path>. A file over maxBytes answers too-large with its size.
async function readExportPartChecked(folder, path, maxBytes) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  try {
    let dir = await cfFilesFolderHandle(folder, false);
    if (!dir) return { success: false, code: 'missing', error: `${folder} is not in the chats folder` };
    const parts = String(path).split('/');
    for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part);
    const file = await (await dir.getFileHandle(parts[parts.length - 1])).getFile();
    if (maxBytes && file.size > maxBytes) return { success: false, code: 'too-large', size: file.size, error: `${path} is ${file.size} bytes` };
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { success: true, base64: btoa(binary), type: file.type || '', size: file.size };
  } catch (err) {
    return { success: false, code: err.name === 'NotFoundError' ? 'missing' : 'read', error: `${err.name}: ${err.message}` };
  }
}

// Writes one file at chats/<folder>/<path>. data is { text }, { base64 } or { url, fixExtension }: a url on claude.ai
// is downloaded here, and with fixExtension the name's extension follows the type the download answered. A download
// that claude.ai answers 403, 404 or 410 returns gone. Returns { success, path } with the path written.
async function writeExportPartChecked(folder, path, data) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  let body;
  let written = String(path);
  try {
    if (typeof data.text === 'string') body = data.text;
    else if (typeof data.base64 === 'string') body = cfBytesOfBase64(data.base64);
    else if (typeof data.url === 'string' && data.url.startsWith('https://claude.ai/')) {
      const res = await fetch(data.url, { credentials: 'include' });
      if ([403, 404, 410].includes(res.status)) return { success: false, gone: true, error: `the download answered ${res.status}` };
      if (!res.ok) return { success: false, code: 'download', error: `the download answered ${res.status}` };
      body = await res.blob();
      const ext = CF_MIME_EXT[String(res.headers.get('content-type') || '').split(';')[0].trim()];
      if (data.fixExtension && ext && !written.toLowerCase().endsWith('.' + ext)) written = written.replace(/(\.[^./]+)?$/, '.' + ext);
    } else {
      return { success: false, code: 'write', error: 'the file request carried no text, bytes or claude.ai address' };
    }
    const parts = written.split('/');
    let dir = await cfFilesFolderHandle(folder, true);
    for (const part of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(part, { create: true });
    const writable = await (await dir.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
    await writable.write(body);
    await writable.close();
    return { success: true, path: written };
  } catch (err) {
    return { success: false, code: 'write', error: `${err.name}: ${err.message}` };
  }
}
