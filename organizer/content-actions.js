// organizer/content-actions.js
// Runs the clicks on the rows of the search's Chats list. Shared with the library.
// Globals: revealContentExport, downloadContentChat
// Depends on: organizer/content-search.js (contentExportedPrefixes, refreshContentSearchRows), lib/chat-markdown.js (exportIdPrefix),
//             lib/page-dialog.js (cfPageAlert), the page's host file (cfHostOpenChat, cfHostRevealExport, cfHostExportChat)
// Notes: docs/notes/organizer/content-actions.js.md

// Show in folder: Claude Folders Helper opens File Explorer at the chat's export, found by its file name, else by the
// chat's id prefix. A failure is logged with its reason, and the dialog says what is known in plain words.
async function revealContentExport(btn) {
  const res = await cfHostRevealExport(btn.dataset.chatId, btn.dataset.file || null);
  if (res && res.success) return;
  console.log('[SEARCH] File Explorer was not opened:', (res && res.code) || 'no code', (res && res.error) || 'no answer');
  cfPageAlert('File Explorer not opened', res && res.code === 'not-found'
    ? 'This chat\'s export isn\'t in your data folder. A sync of the chat\'s account saves it there again.'
    : 'The folder couldn\'t be opened right now. Please try again in a moment.');
}

// Download: the background exports this login's chat through its claude.ai tab into chats/, and the row is drawn
// again with View export (cfHostExportChat). A failure shows the plain words the host gives in text.
async function downloadContentChat(btn) {
  btn.disabled = true;
  btn.textContent = 'Downloading...';
  const res = await cfHostExportChat(btn.dataset.chatId, btn.dataset.title);
  if (res && res.success) {
    contentExportedPrefixes.add(exportIdPrefix(btn.dataset.chatId).toLowerCase());
    refreshContentSearchRows();
    return;
  }
  btn.disabled = false;
  btn.textContent = 'Download';
  cfPageAlert('Chat not downloaded', (res && res.text) || 'This chat couldn\'t be downloaded right now. Please try again in a moment.');
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('contentSearchList')?.addEventListener('click', (e) => {
    const open = e.target.closest('.content-search-open');
    if (open) {
      e.preventDefault();
      cfHostOpenChat(open.dataset.chatId, open.dataset.title);
      return;
    }
    const reveal = e.target.closest('.content-search-reveal');
    if (reveal) revealContentExport(reveal);
    const download = e.target.closest('.content-search-download');
    if (download) downloadContentChat(download);
  });
});
