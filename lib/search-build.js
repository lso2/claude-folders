// lib/search-build.js
// Runs the content search's folder requests from the background on the data folder's chats folder, one time slice each.
// Loaded by the offscreen writer, which answers the background's folderIndexExports and folderCheckExports.
// Globals: cfIndexExportsStep, cfCheckExportsStep
// Depends on: lib/handle-storage.js (loadFolderHandle, checkFolderAccess, cfAccessRefusal), lib/search-index.js
//             (cfIndexChatsStep), lib/search-check.js (cfCheckChatsStep)
// Notes: docs/notes/lib/search-build.js.md

// The data folder's access is checked first. A step with access reads the chats folder (lib/search-index.js).
async function cfIndexExportsStep(after) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  let chats = null;
  try {
    chats = await (await loadFolderHandle()).getDirectoryHandle('chats', { create: false });
  } catch (e) {
    if (e.name !== 'NotFoundError') return { success: false, code: 'read', error: `${e.name}: ${e.message}` };
  }
  return cfIndexChatsStep(chats, after);
}

// The names are from the index. A chats folder not found is a read failure here (lib/search-check.js).
async function cfCheckExportsStep(names, parts) {
  const refusal = cfAccessRefusal(await checkFolderAccess());
  if (refusal) return refusal;
  let chats = null;
  try {
    chats = await (await loadFolderHandle()).getDirectoryHandle('chats', { create: false });
  } catch (e) {
    return { success: false, code: 'read', error: `${e.name}: ${e.message}` };
  }
  return cfCheckChatsStep(chats, names, parts);
}
