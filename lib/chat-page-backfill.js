// lib/chat-page-backfill.js
// Writes the chat pages of chats/ that are missing or older than their export file, one time slice per call.
// Loaded by the offscreen writer for the background's folderWriteChatPages (lib/chat-page-runs.js).
// Globals: CF_PAGE_STEP_MS, CF_PAGE_STEP_FILES, cfChatPageStepOpen, cfChatPageListing, cfChatPageUpdate, cfChatPagesStep
// Depends on: lib/handle-storage.js (checkFolderAccess, cfAccessRefusal, loadFolderHandle), lib/chat-page-file.js
//             (CF_CHAT_PAGE_EXT, cfChatPageName), lib/chat-page-write.js (CF_CHAT_PAGE_EXPORT, cfChatPageInTurn, cfPutChatPage)
// Notes: docs/notes/lib/chat-page-backfill.js.md

// A step starts no new page after this long or after this many pages built. The background waits 60 seconds for a
// step's answer (lib/folder-worker.js).
const CF_PAGE_STEP_MS = 8000;
const CF_PAGE_STEP_FILES = 40;
// True while a step runs in this document. A second step asked for in that time is refused.
let cfChatPageStepOpen = false;

// { chats, exports, pages }: the chats folder's handle, and its export files and pages in maps of name to handle.
// chats is null when the data folder has no chats folder yet.
async function cfChatPageListing() {
  const exports = new Map();
  const pages = new Map();
  let chats = null;
  try {
    chats = await (await loadFolderHandle()).getDirectoryHandle('chats', { create: false });
  } catch (e) {
    if (e.name === 'NotFoundError') return { chats: null, exports, pages };
    throw e;
  }
  for await (const entry of chats.values()) {
    if (entry.kind !== 'file') continue;
    if (CF_CHAT_PAGE_EXPORT.test(entry.name)) exports.set(entry.name, entry);
    else if (entry.name.endsWith(CF_CHAT_PAGE_EXT)) pages.set(entry.name, entry);
  }
  return { chats, exports, pages };
}

// 'current' when the page was written at or after its export, else 'written' once the page is written from the
// export's text. pageEntry is null for a page the listing did not hold. An empty page, the file a failed first write left
// behind, is written again.
async function cfChatPageUpdate(chats, exportEntry, pageEntry) {
  const source = await exportEntry.getFile();
  const page = pageEntry ? await pageEntry.getFile() : null;
  if (page && page.size > 0 && page.lastModified >= source.lastModified) return 'current';
  await cfPutChatPage(chats, exportEntry.name, await source.text());
  return 'written';
}

// after: the last export name the step before checked, or null to start a pass. Exports are checked in name order, each
// in its turn among this document's page writes (lib/chat-page-write.js). Returns { success, total, written, current,
// failed, remaining, next, firstError, ms }: remaining counts the exports after next, and next is null once every
// export is checked. A step that wrote no page while CF_PAGE_STEP_FILES of its pages failed answers a failure.
async function cfChatPagesStep(after) {
  if (cfChatPageStepOpen) return { success: false, code: 'busy', error: 'Another chat page step is running in this document' };
  cfChatPageStepOpen = true;
  const started = Date.now();
  try {
    const refusal = cfAccessRefusal(await checkFolderAccess());
    if (refusal) return refusal;
    let listing;
    try {
      listing = await cfChatPageListing();
    } catch (e) {
      return { success: false, code: 'read', error: `${e.name}: ${e.message}` };
    }
    const names = Array.from(listing.exports.keys()).sort();
    const first = after === null ? 0 : names.findIndex(name => name > after);
    const start = first < 0 ? names.length : first;
    const tally = { written: 0, current: 0, failed: 0 };
    let firstError = null;
    let index = start;
    // Every step checks at least one export, even after a slow listing
    for (; index < names.length; index++) {
      if (index > start && (tally.written + tally.failed >= CF_PAGE_STEP_FILES || Date.now() - started >= CF_PAGE_STEP_MS)) break;
      const name = names[index];
      const page = listing.pages.get(cfChatPageName(name)) || null;
      try {
        tally[await cfChatPageInTurn(() => cfChatPageUpdate(listing.chats, listing.exports.get(name), page))] += 1;
      } catch (e) {
        tally.failed += 1;
        if (!firstError) firstError = `${name}: ${e.name}: ${e.message}`;
      }
    }
    if (!tally.written && tally.failed >= CF_PAGE_STEP_FILES) {
      return { success: false, code: 'write', error: `${tally.failed} chat pages failed and none was written. The first: ${firstError}` };
    }
    return { success: true, total: names.length, ...tally, remaining: names.length - index,
      next: index < names.length ? names[index - 1] : null, firstError, ms: Date.now() - started };
  } finally {
    cfChatPageStepOpen = false;
  }
}
