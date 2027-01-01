// organizer/export-forward.js
// Forwards a link to organizer/export-view.html?file=<export name>, saved before 1.8.0, to the chat in the organizer:
// organizer/index.html?chat=<chat id>.
// Globals: forwardExportView
// Depends on: background.js (readExportFile)
// Notes: docs/notes/organizer/export-forward.js.md

// The chat id is read from the export's header, "**Chat ID:**" or, for Cowork, "**Session ID:**". A Cowork export's file
// name starts with the whole session id too. For an export that cannot be read, the folder list is shown.
async function forwardExportView() {
  const file = new URLSearchParams(location.search).get('file') || '';
  let chatId = (/^(cse_[A-Za-z0-9]+)_/.exec(file) || [])[1] || '';
  if (file && !chatId) {
    try {
      const res = await chrome.runtime.sendMessage({ action: 'readExportFile', filename: file, maxBytes: 16000 });
      const head = res && res.success ? String(res.content || '').slice(0, 4000) : '';
      chatId = (/^\*\*(?:Chat|Session) ID:\*\* *(\S+)/m.exec(head) || [])[1] || '';
      if (!chatId) console.log('[ORGANIZER] No chat id read from', file + ':', (res && res.error) || 'no id line');
    } catch (e) {
      console.log('[ORGANIZER] Export not read for the old link:', file, e.message);
    }
  }
  location.replace(chatId ? `index.html?chat=${encodeURIComponent(chatId)}` : 'index.html');
}

forwardExportView();
