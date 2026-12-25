// content/cf-import-watch.js
// Finishes each started import: its group, its folder, Claude's reply and its title.
// Globals: CF_REPLY_WAIT_MS, CF_REPLY_POLL_MS, CF_MESSAGE_SAVED_WAIT_MS, cfImportEntry, cfReadImportedChat,
//          cfImportMessageSaved, cfWaitForChatReply, cfFileImport, cfRenameImportedChat, cfWatchImport
// Depends on: lib/chat-exporter.js (conversationUrl), lib/cowork-api.js, content/cf-composer.js (CF_COMPOSER, cfSleep),
//             content/cf-cowork-import.js (cfWaitForCoworkTurn), content/cf-import-groups.js (cfPlaceImport),
//             content/cf-import.js (cfSaveImportQueue), content/cf-import-controls.js (cfShowImportBar)
// Notes: docs/notes/content/cf-import-watch.js.md

// Longest wait for Claude's reply. The chat's place in the run is then given to the next one.
const CF_REPLY_WAIT_MS = 5 * 60 * 1000;
const CF_REPLY_POLL_MS = 5000;
// Longest wait for a sent message to be in the saved chat before the page is left
const CF_MESSAGE_SAVED_WAIT_MS = 30000;

// The record of a started chat, stored in the queue until the chat is finished. Each step done is marked on it, and a
// page load continues with the first step not done. unsaved is true until the message is known to be saved.
function cfImportEntry(queue, item, source, chatId) {
  const cowork = isCoworkSessionId(chatId);
  const now = new Date().toISOString();
  return {
    chatId,
    title: item.title,
    orgId: item.orgId,
    sentAt: now,
    unsaved: true,
    group: item.group || null,
    filed: false,
    filing: {
      folderId: source.folderId,
      folderName: source.folderName,
      category: source.category,
      replaces: item.replaces || [],
      chat: {
        id: chatId,
        title: item.title,
        url: cowork ? coworkSessionUrl(chatId) : `https://claude.ai/chat/${chatId}`,
        date: now.split('T')[0],
        updatedAt: now,
        relativeDate: 'Just now',
        snippet: '',
        projectId: null,
        starred: false,
        orgId: item.orgId,
        orgName: null,
        tags: cowork ? ['cowork', 'imported'] : ['imported'],
        importedFrom: source.importedFrom
      }
    }
  };
}

// The saved messages of a chat: { asked, reply }. reply is the text of the last message when Claude wrote it.
async function cfReadImportedChat(orgId, chatId) {
  const res = await fetch(conversationUrl(orgId, chatId, 0));
  if (!res.ok) throw new Error(`the conversation request returned ${res.status}`);
  const messages = (await res.json()).chat_messages || [];
  const last = messages[messages.length - 1];
  const text = last && last.sender === 'assistant'
    ? (last.text || '') + (Array.isArray(last.content) ? last.content.map(part => part.text || '').join('') : '')
    : '';
  return { asked: messages.some(m => m.sender === 'human'), reply: text };
}

// True once the server has the sent message. Leaving the page before that could end the request that sends it.
async function cfImportMessageSaved(entry) {
  const deadline = Date.now() + CF_MESSAGE_SAVED_WAIT_MS;
  while (Date.now() < deadline) {
    try {
      if (isCoworkSessionId(entry.chatId)) {
        const { batch } = await fetchCoworkEventPage(entry.chatId, entry.orgId, null);
        if (batch.some(event => event.event_type === 'user' || event.event_type === 'assistant')) return true;
      } else if ((await cfReadImportedChat(entry.orgId, entry.chatId)).asked) return true;
    } catch (e) {
      console.log('[IMPORT] Could not read', entry.chatId, 'after sending:', e.message);
    }
    await cfSleep(1000);
  }
  return false;
}

// A reply is finished once 2 reads in a row have the same text. On the chat's own page the stop button is absent too.
async function cfWaitForChatReply(entry, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let before = '';
  while (Date.now() < deadline) {
    try {
      const { reply } = await cfReadImportedChat(entry.orgId, entry.chatId);
      const streaming = window.location.pathname === `/chat/${entry.chatId}` && !!document.querySelector(CF_COMPOSER.stop);
      if (reply && reply === before && !streaming) return true;
      before = reply;
    } catch (e) {
      console.log('[IMPORT] Could not read', entry.chatId, 'while waiting for its reply:', e.message);
    }
    await cfSleep(CF_REPLY_POLL_MS);
  }
  return false;
}

// The folder linked to the chat's group is used when there is one
async function cfFileImport(entry, groupId) {
  const linked = groupId ? folders.find(f => f.groupId === groupId) : null;
  const folder = linked ? { folderId: linked.id, folderName: linked.name, category: linked.category } : {};
  const answer = await chrome.runtime.sendMessage({ action: 'fileImportedChat', ...entry.filing, ...folder });
  if (!answer || !answer.success) throw new Error((answer && answer.error) || 'the background answered nothing');
}

// Claude titles a new chat from its first exchange. The import waits until that title
// is in the conversation list, then replaces it with the source chat's own title.
async function cfRenameImportedChat(orgId, chatId, title) {
  for (let i = 0; i < 20; i++) {
    const res = await fetch(`/api/organizations/${orgId}/chat_conversations?limit=50&offset=0`);
    const list = res.ok ? await res.json() : [];
    const entry = Array.isArray(list) ? list.find(c => c.uuid === chatId) : null;
    if (entry && entry.name) break;
    await cfSleep(1000);
  }
  const put = await fetch(`/api/organizations/${orgId}/chat_conversations/${chatId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: title })
  });
  if (!put.ok) console.log('[IMPORT] Renaming', chatId, 'returned', put.status);
  return put.ok;
}

// Takes one started chat to its end, then takes it out of the queue's running chats and wakes the run
async function cfWatchImport(live, entry) {
  const queue = live.queue;
  const result = queue.results.find(r => r.chatId === entry.chatId) || {};
  const cowork = isCoworkSessionId(entry.chatId);
  if (entry.unsaved && await cfImportMessageSaved(entry)) {
    entry.unsaved = false;
    await cfSaveImportQueue(queue);
    live.wake();
  }
  const groupId = entry.group && queue.groupIds ? queue.groupIds[entry.group] || null : null;
  if (!entry.filed) {
    let placed = null;
    try {
      if (groupId || entry.filing.replaces.length) {
        await cfPlaceImport(entry.orgId, entry.chatId, groupId, entry.filing.replaces);
        placed = groupId;
      }
    } catch (e) {
      console.log('[IMPORT] Could not place', entry.chatId, 'in its group -', e.message);
      result.ungrouped = !!groupId;
    }
    try {
      await cfFileImport(entry, placed);
    } catch (e) {
      console.log('[IMPORT] Could not file', entry.chatId, '-', e.message);
    }
    entry.filed = true;
    await cfSaveImportQueue(queue);
  }
  // A page loaded after the wait has ended still reads the reply for 15 seconds
  const waitMs = Math.max(15000, new Date(entry.sentAt).getTime() + CF_REPLY_WAIT_MS - Date.now());
  const done = cowork ? await cfWaitForCoworkTurn(entry.chatId, entry.orgId, waitMs) : await cfWaitForChatReply(entry, waitMs);
  if (!done) {
    result.unanswered = true;
    console.log('[IMPORT] No finished reply in', entry.chatId, 'after', CF_REPLY_WAIT_MS / 60000, 'minutes');
  }
  try {
    if (cowork) await renameCoworkSession(entry.chatId, entry.title, entry.orgId);
    else await cfRenameImportedChat(entry.orgId, entry.chatId, entry.title);
  } catch (e) {
    console.log('[IMPORT] Could not rename', entry.chatId, '-', e.message);
  }
  queue.active = queue.active.filter(other => other !== entry);
  await cfSaveImportQueue(queue);
  cfShowImportBar();
  live.wake();
}
