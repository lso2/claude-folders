// content/cf-export-filing.js
// Adds a chat exported from its page to Unsorted Chats when no folder of this login has it.
// Globals: cfFileExportedChat
// Depends on: content/cf-data.js (loadData), content/cf-state.js (folders), lib/chat-exporter.js (describeAge),
//             lib/cowork-api.js (isCoworkSessionId, sessionProductOfUrl), background.js (fileImportedChat)
// Notes: docs/notes/content/cf-export-filing.js.md

// The folder data names the account's chats for other accounts' imports, and a sync adds a chat to it only later.
// The folders are read again first, so a chat already in a folder stays there.
async function cfFileExportedChat(chatId, markdown, updatedAt) {
  try {
    await loadData();
    if (folders.some(f => (f.chats || []).some(c => c.id === chatId))) return;
    const url = window.location.origin + window.location.pathname;
    const stamp = updatedAt || new Date().toISOString();
    const session = isCoworkSessionId(chatId);
    const answer = await chrome.runtime.sendMessage({
      action: 'fileImportedChat',
      folderId: 'unsorted',
      folderName: 'Unsorted Chats',
      category: 'Personal',
      chat: {
        id: chatId,
        title: (/^# (.+)/.exec(markdown) || [])[1] || 'Untitled',
        url,
        date: stamp.split('T')[0],
        updatedAt: stamp,
        relativeDate: describeAge(stamp),
        snippet: '',
        projectId: null,
        starred: false,
        orgId: await window.chatExporter.getActiveOrganizationId(),
        orgName: null,
        tags: session ? [sessionProductOfUrl(url) === 'code' ? 'claude-code' : 'cowork'] : []
      }
    });
    if (!answer || !answer.success) throw new Error((answer && answer.error) || 'the background answered nothing');
    await loadData();
  } catch (e) {
    console.log('[EXPORT]', chatId, 'was not added to Unsorted Chats:', e.message);
  }
}
