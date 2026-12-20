// content/cf-import.js
// Imports each queued shared chat or Cowork export into this account with its transcript attached.
// Globals: CF_IMPORT_OWNER_KEY, CF_REPLY_WAIT_MS, cfImportOwnerToken, cfLoadImportQueue, cfSaveImportQueue,
//          cfImportPrompt, cfImportSourceId, cfShareImportSource, cfImportSource, cfImportSharePage,
//          cfStartImportRun, cfResumeImport, cfRunImportStep, cfRenameImportedChat, cfFinishImportStep,
//          cfAdvanceImport, cfImportNoun, cfFinishImportRun
// Depends on: lib/share-snapshots.js, lib/chat-markdown.js, lib/cowork-api.js, content/cf-composer.js,
//             content/cf-import-registry.js, content/cf-cowork-import.js, content/cf-migrate-source.js,
//             content/cf-disk.js, content/cf-notify.js, content/cf-panel.js (cfClosePanel), content/cf-import-controls.js,
//             content/cf-import-record.js (cfImportRunFinish)
// Notes: docs/notes/content/cf-import.js.md

// A run is resumed only in the tab whose sessionStorage has this token
const CF_IMPORT_OWNER_KEY = 'cf-import-owner';

// Longest wait for Claude's reply before the run's next item is started
const CF_REPLY_WAIT_MS = 5 * 60 * 1000;

function cfImportOwnerToken(create) {
  let token = sessionStorage.getItem(CF_IMPORT_OWNER_KEY);
  if (!token && create) {
    token = 'run_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    sessionStorage.setItem(CF_IMPORT_OWNER_KEY, token);
  }
  return token;
}

async function cfLoadImportQueue() {
  const stored = await chrome.storage.local.get(cfImportQueueKey());
  return stored[cfImportQueueKey()] || null;
}

async function cfSaveImportQueue(queue) {
  if (queue) await chrome.storage.local.set({ [cfImportQueueKey()]: queue });
  else await chrome.storage.local.remove(cfImportQueueKey());
}

function cfImportPrompt(item, snapshot) {
  const title = snapshot.snapshot_name || item.title;
  const who = item.creatorName || (snapshot.creator && snapshot.creator.full_name) || '';
  const sharer = who ? `a conversation ${who} shared with me` : 'a conversation shared with me';
  const where = item.projectName ? ` in the "${item.projectName}" project` : '';
  return `Attached is an exported transcript of "${title}", ${sharer}${where}. ` +
    'Reconstruct it here as our working context. Summarize what was asked and what was concluded, ' +
    'list the key facts, decisions and open questions, and keep any code, documents or drafts from it intact. ' +
    'Then treat that conversation as ours and continue from where it ended.';
}

// The key an import is recorded under: the Cowork session id, the other account's chat id, or the snapshot id
function cfImportSourceId(item) {
  if (item.kind === 'cowork') return item.sessionId;
  if (item.kind === 'migrate') return item.sourceId;
  return item.snapshotId;
}

// A shared chat is exported and attached as the same file, and its copy is filed in
// a folder named for the project it was shared in
async function cfShareImportSource(item) {
  const snapshot = await fetchSnapshot(item.orgId, item.snapshotId);
  const markdown = snapshotToMarkdown(snapshot, item.projectName);
  return {
    sourceId: item.snapshotId,
    surface: 'chat',
    filename: generateExportFilename(item.snapshotId, snapshot.snapshot_name || item.title),
    exportMarkdown: markdown,
    attachMarkdown: markdown,
    prompt: cfImportPrompt(item, snapshot),
    importedFrom: {
      snapshotId: item.snapshotId,
      conversationId: snapshot.conversation_uuid || null,
      sharedBy: item.creatorName,
      projectId: item.projectId,
      projectName: item.projectName
    },
    folderId: 'shared-' + (item.projectId || 'links'),
    folderName: item.projectName || 'Shared links',
    category: 'Shared'
  };
}

async function cfImportSource(item) {
  if (item.kind === 'cowork') return cfCoworkImportSource(item);
  if (item.kind === 'migrate') return cfMigrateImportSource(item);
  return cfShareImportSource(item);
}

// The Import button on a /share/ page
async function cfImportSharePage(btn, snapshotId) {
  const restore = cfSetButtonBusy(btn, 'Preparing...');
  try {
    const orgId = await window.chatExporter.getActiveOrganizationId();
    const snapshot = await fetchSnapshot(orgId, snapshotId);
    const item = {
      snapshotId,
      orgId,
      title: snapshot.snapshot_name || 'Shared chat',
      creatorName: (snapshot.creator && snapshot.creator.full_name) || snapshot.created_by || '',
      projectId: snapshot.project_uuid || null,
      projectName: await cfShareProjectName(orgId, snapshot.project_uuid),
      sharedAt: snapshot.created_at || null
    };

    let imported = await cfLoadImported();
    if (!imported[snapshotId]) {
      await cfReconcileImported(orgId, [item]);
      imported = await cfLoadImported();
    }
    const earlier = imported[snapshotId];
    if (earlier && earlier.chatId) {
      cfNotifyAction('import', `"${item.title}" is already imported.`, [
        { label: 'Open chat', primary: true, onClick: () => window.location.assign(`/chat/${earlier.chatId}`) },
        { label: 'Import again', onClick: () => cfStartImportRun([item]) }
      ]);
      return;
    }
    await cfStartImportRun([item]);
  } catch (e) {
    console.log('[IMPORT] Import not started:', e.message);
    showNotification('The import couldn\'t start right now. Please try again in a moment.', true);
  } finally {
    restore();
  }
}

// options.batchSize: the run pauses after each batch of this many items. Without it the run goes to the end.
async function cfStartImportRun(items, options) {
  sessionStorage.removeItem(CF_IMPORT_STOP_KEY);
  sessionStorage.removeItem(CF_IMPORT_PAUSE_KEY);
  const queue = {
    owner: cfImportOwnerToken(true),
    items,
    index: 0,
    stage: 'compose',
    chatId: null,
    results: [],
    batchSize: (options && options.batchSize) || 0,
    paused: null,
    startedAt: new Date().toISOString()
  };
  await cfSaveImportQueue(queue);
  cfClosePanel();
  if (window.location.pathname === '/new') await cfRunImportStep(queue);
  else window.location.assign('/new');
}

// Called on every page load once the account key is known
async function cfResumeImport() {
  const queue = await cfLoadImportQueue();
  if (!queue || queue.owner !== cfImportOwnerToken(false)) return;
  if (queue.paused) {
    cfShowImportPaused(queue);
    return;
  }
  const path = window.location.pathname;
  if (queue.stage === 'compose') {
    if (path === '/new') await cfRunImportStep(queue);
    else window.location.assign('/new');
    return;
  }
  if (queue.stage === 'sent' && (path === `/chat/${queue.chatId}` || path === `/cowork/${queue.chatId}`)) {
    await cfFinishImportStep(queue);
    return;
  }
  // A reload mid-send leaves the message's fate unknown. The item is recorded as
  // interrupted and never sent twice.
  if (queue.stage === 'sending') {
    const item = queue.items[queue.index];
    queue.results.push({ sourceId: cfImportSourceId(item), title: item.title, error: 'the page was reloaded while the message was being sent' });
  }
  await cfAdvanceImport(queue);
}

async function cfRunImportStep(queue) {
  // A Stop or Pause clicked while the next page loaded takes effect before anything is sent
  if (cfImportStopRequested()) {
    await cfFinishImportRun(queue);
    return;
  }
  if (cfImportPauseRequested()) {
    await cfPauseImport(queue, 'request');
    return;
  }
  const item = queue.items[queue.index];
  const position = `${queue.index + 1} of ${queue.items.length}`;
  syncInProgress = true;
  cfImportProgress(`Importing ${position}: ${item.title}`);
  try {
    const source = await cfImportSource(item);
    // A shared chat is saved to the data folder first. A Cowork export is already there.
    if (source.exportMarkdown) await cfSaveExport(source.filename, source.exportMarkdown, null);

    const surfaceName = source.surface === 'cowork' ? 'Cowork' : 'Chat';
    let composer = await cfComposerReady(30000);
    if (!composer) throw new Error('the message composer did not appear within 30 seconds');
    if (!cfSelectSurface(source.surface)) throw new Error(`the ${surfaceName} option was not found in the composer`);
    composer = await cfComposerReady(10000);
    if (!composer) throw new Error(`the message composer disappeared after choosing ${surfaceName}`);
    if (!await cfAttachFile(composer.file, source.filename, source.attachMarkdown, source.attachFiles)) throw new Error('no attachment thumbnail appeared within 20 seconds');
    if (!cfInsertPrompt(composer.input, source.prompt)) throw new Error("the composer's insertText command returned false");

    queue.stage = 'sending';
    await cfSaveImportQueue(queue);
    // The send button stays disabled while the attachments upload, and a full import's files take longer
    const sendWaitMs = source.attachFiles && source.attachFiles.length ? 180000 : 60000;
    if (!await cfSendWhenReady(sendWaitMs, composer.input, source.prompt)) throw new Error(`for ${sendWaitMs / 1000} seconds, the send button was missing or disabled, or the message box did not show the request`);
    const chatId = await cfWaitForNewConversation(60000);
    if (!chatId) throw new Error('the page address did not change to a new chat or Cowork task within 60 seconds of sending');
    const cowork = isCoworkSessionId(chatId);

    queue.stage = 'sent';
    queue.chatId = chatId;
    await cfSaveImportQueue(queue);
    const now = new Date().toISOString();
    await cfRecordImported(source.sourceId, { chatId, title: item.title, via: item.migrated ? 'migration' : 'import', importedAt: now });
    await chrome.runtime.sendMessage({
      action: 'fileImportedChat',
      folderId: source.folderId,
      folderName: source.folderName,
      category: source.category,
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
    });
    queue.results.push({ sourceId: source.sourceId, title: item.title, chatId, filesUnread: source.filesUnread || 0 });
    await cfSaveImportQueue(queue);
    await cfFinishImportStep(queue);
  } catch (e) {
    console.log('[IMPORT]', item.title, '-', e.message);
    queue.results.push({ sourceId: cfImportSourceId(item), title: item.title, error: e.message });
    await cfAdvanceImport(queue);
  }
}

// Claude titles a new chat from its first exchange. The import waits until that title
// is in the conversation list, then replaces it with the shared chat's own title.
async function cfRenameImportedChat(orgId, chatId, title) {
  for (let i = 0; i < 20; i++) {
    const res = await fetch(`/api/organizations/${orgId}/chat_conversations?limit=20&offset=0`);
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

// The next import is started only after Claude's reply in this one is finished. A Cowork
// task's turn is read from its event log, a chat's from the page.
async function cfFinishImportStep(queue) {
  const item = queue.items[queue.index];
  const cowork = isCoworkSessionId(queue.chatId);
  cfImportProgress(`Waiting for Claude's reply to ${item.title}`);
  const done = cowork
    ? await cfWaitForCoworkTurn(queue.chatId, item.orgId, CF_REPLY_WAIT_MS)
    : await cfWaitForReplyDone(CF_REPLY_WAIT_MS);
  if (!done) console.log('[IMPORT] Reply still running after', CF_REPLY_WAIT_MS / 60000, 'minutes; moving on');
  try {
    if (cowork) await renameCoworkSession(queue.chatId, item.title, item.orgId);
    else await cfRenameImportedChat(item.orgId, queue.chatId, item.title);
  } catch (e) {
    console.log('[IMPORT] Could not rename', queue.chatId, '-', e.message);
  }
  await cfAdvanceImport(queue);
}

async function cfAdvanceImport(queue) {
  queue.index++;
  queue.stage = 'compose';
  queue.chatId = null;
  if (queue.index >= queue.items.length || cfImportStopRequested()) {
    await cfFinishImportRun(queue);
    return;
  }
  if (cfImportPauseRequested()) {
    await cfPauseImport(queue, 'request');
    return;
  }
  if (queue.batchSize > 0 && queue.index % queue.batchSize === 0) {
    await cfPauseImport(queue, 'batch');
    return;
  }
  await cfSaveImportQueue(queue);
  window.location.assign('/new');
}

function cfImportNoun(items) {
  if (items.every(item => item.migrated)) return 'chats from the other account';
  if (items.every(item => item.kind === 'cowork')) return 'Cowork chats';
  return 'shared chats';
}

async function cfFinishImportRun(queue) {
  await cfSaveImportQueue(null);
  const stopped = cfImportStopRequested() && queue.index < queue.items.length;
  sessionStorage.removeItem(CF_IMPORT_STOP_KEY);
  sessionStorage.removeItem(CF_IMPORT_PAUSE_KEY);
  syncInProgress = false;
  hideSyncProgressBar();
  const done = queue.results.filter(r => r.chatId);
  const failed = queue.results.filter(r => r.error);
  failed.forEach(r => console.log('[IMPORT] Not imported:', r.title, '-', r.error));
  const total = queue.items.length;
  const cowork = queue.items.every(item => item.kind === 'cowork');
  let message;
  if (stopped) {
    message = `Stopped. Imported ${done.length} of ${total} ${cfImportNoun(queue.items)}, and ${total - queue.index} were not started. Starting the import again skips the imported ones.`;
  } else if (total === 1 && done.length === 1) {
    message = cowork ? `Imported "${done[0].title}" as a Cowork task.` : `Imported "${done[0].title}" as a new chat.`;
  } else {
    message = `Imported ${done.length} of ${total} ${cfImportNoun(queue.items)}.`;
  }
  if (failed.length) message += ` ${failed.length} couldn't be imported this time. Starting the import again tries ${failed.length === 1 ? 'it' : 'them'} again.`;
  // A file of a chat's files folder that was too large or not readable went without it (content/cf-import-files.js)
  const unread = done.reduce((n, r) => n + (r.filesUnread || 0), 0);
  if (unread) message += ` ${unread} of the chats' saved ${unread === 1 ? 'file' : 'files'} couldn't be attached.`;
  cfImportRunFinish([message], stopped ? 'Stopped in the claude.ai tab.' : null);
  cfNotifyAction('import', message, [], failed.length > 0);
}
