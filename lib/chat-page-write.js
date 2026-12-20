// lib/chat-page-write.js
// Writes the chat page chats/<name>.html beside an export file, one page at a time in this document.
// Loaded by the offscreen writer, after lib/chat-page-file.js and lib/export-files.js.
// Globals: CF_CHAT_PAGE_EXPORT, cfChatPageQueue, cfChatPageInTurn, cfChatPageFiles, cfPutChatPage, cfWriteExportWithPage
// Depends on: lib/chat-page-file.js (cfChatPageName, cfChatPageHtml), lib/export-files.js (writeExportFileChecked),
//             lib/handle-storage.js (loadFolderHandle), lib/file-names.js (cfFilesFolderOf, CF_SWAP_FILE_NAME)
// Notes: docs/notes/lib/chat-page-write.js.md

// The export file names in chats/, as the export listings read them (lib/export-files.js listExportedChats)
const CF_CHAT_PAGE_EXPORT = /^[^\\/]+\.md$/;
// The end of the last page write queued in this document. Page writes run one at a time in the order they were queued.
// The page of an export saved while the backfill builds its older page is queued after that one (lib/chat-page-backfill.js).
let cfChatPageQueue = Promise.resolve();

// Runs work after every page write queued before it, and returns its result or throws its exception
function cfChatPageInTurn(work) {
  const turn = cfChatPageQueue.then(work);
  cfChatPageQueue = turn.catch(() => {});
  return turn;
}

// The export's files folder chats/<name>_files for its page: [{ path, size }] sorted by path, every path relative to the
// folder with its parts joined by "/". A missing folder lists none. chats: the chats folder's handle.
async function cfChatPageFiles(chats, exportName) {
  let top;
  try {
    top = await chats.getDirectoryHandle(cfFilesFolderOf(exportName), { create: false });
  } catch (e) {
    if (e.name === 'NotFoundError') return [];
    throw e;
  }
  const files = [];
  const walk = async (dir, prefix) => {
    for await (const entry of dir.values()) {
      if (entry.kind === 'directory') await walk(entry, `${prefix}${entry.name}/`);
      else if (!CF_SWAP_FILE_NAME.test(entry.name)) files.push({ path: prefix + entry.name, size: (await entry.getFile()).size });
    }
  };
  await walk(top, '');
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

// Writes the page of chats/<exportName> from the export's text and its files folder's list. When the list fails, its
// reason is logged and the page is written with no files. A failed write is aborted. For a new page, the empty file
// made before the write stays until the backfill writes the page again.
async function cfPutChatPage(chats, exportName, markdown) {
  let files = [];
  try {
    files = await cfChatPageFiles(chats, exportName);
  } catch (e) {
    console.log('[PAGES] Files of', exportName, 'not listed for its chat page:', `${e.name}: ${e.message}`);
  }
  const html = await cfChatPageHtml(exportName, markdown, files);
  const writable = await (await chats.getFileHandle(cfChatPageName(exportName), { create: true })).createWritable();
  try {
    await writable.write(html);
    await writable.close();
  } catch (e) {
    await writable.abort().catch(() => {});
    throw e;
  }
}

// Writes one export file, then its chat page from the same text, and returns the export's own result. A page that
// fails is logged with its reason. The backfill writes it on its next pass (lib/chat-page-backfill.js).
async function cfWriteExportWithPage(filename, content) {
  const written = await writeExportFileChecked(filename, content);
  if (!written.success || typeof content !== 'string' || !CF_CHAT_PAGE_EXPORT.test(String(filename))) return written;
  try {
    await cfChatPageInTurn(async () => {
      const chats = await (await loadFolderHandle()).getDirectoryHandle('chats', { create: false });
      await cfPutChatPage(chats, filename, content);
    });
  } catch (e) {
    console.log('[PAGES] Chat page not written for', filename + ':', `${e.name}: ${e.message}`);
  }
  return written;
}
