// content/cf-import.js
// Runs an import: starts each queued chat in this account with its transcript attached, several at the same time.
// Globals: CF_IMPORT_OWNER_KEY, cfImportLive, cfImportOwnerToken, cfLoadImportQueue, cfSaveImportQueue, cfImportPrompt,
//          cfImportSourceId, cfShareImportSource, cfImportSource, cfImportSharePage, cfStartImportRun, cfResumeImport,
//          cfRunImport, cfSendImport, cfImportNoun, cfFinishImportRun
// Depends on: lib/share-snapshots.js, lib/chat-markdown.js, lib/cowork-api.js, content/cf-composer.js,
//             content/cf-import-registry.js, content/cf-import-deleted.js, content/cf-cowork-import.js, content/cf-migrate-source.js, content/cf-disk.js,
//             content/cf-import-draft.js, content/cf-model-menu.js, content/cf-import-watch.js, content/cf-import-groups.js, content/cf-import-controls.js,
//             content/cf-import-record.js (cfImportRunFinish), content/cf-notify.js, content/cf-panel.js (cfClosePanel)
// Notes: docs/notes/content/cf-import.js.md

// A run is resumed only in the tab whose sessionStorage has this token
const CF_IMPORT_OWNER_KEY = 'cf-import-owner';

// The run in progress on this page, or null: { queue, sending, composerUsed, wake }. sending is the title of the chat
// being sent. wake() has the run look at its state again.
let cfImportLive = null;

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

    const gone = await cfForgetDeletedImports(orgId, [snapshotId]);
    if (gone[snapshotId]) item.replaces = [gone[snapshotId]];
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

// options.parallel: the number of chats running at the same time, 1 without it. options.batchSize: the run pauses after
// each batch of this many items. options.model and options.effort:
// content/cf-model-menu.js, empty for the ones selected in Claude. options.groups and options.placed:
// content/cf-import-groups.js.
async function cfStartImportRun(items, options) {
  if (cfImportLive) {
    cfRevealImportBar();
    return;
  }
  const chosen = options || {};
  cfClearImportFlags();
  const queue = {
    owner: cfImportOwnerToken(true),
    items,
    index: 0,
    stage: 'compose',
    active: [],
    results: [],
    parallel: chosen.parallel || 1,
    batchSize: chosen.batchSize || 0,
    batchHeld: 0,
    model: chosen.model || '',
    effort: chosen.effort || '',
    unset: '',
    groups: chosen.groups || [],
    placed: chosen.placed || [],
    groupIds: null,
    groupsFailed: false,
    startedAt: new Date().toISOString()
  };
  await cfSaveImportQueue(queue);
  cfClosePanel();
  if (window.location.pathname === '/new') await cfRunImport(queue);
  else window.location.assign('/new');
}

// Called on every page load once the account key is known
async function cfResumeImport() {
  const queue = await cfLoadImportQueue();
  if (!queue || queue.owner !== cfImportOwnerToken(false)) return;
  if (!Array.isArray(queue.active)) {
    console.log('[IMPORT] The stored run was started by an earlier version and is not continued');
    await cfSaveImportQueue(null);
    return;
  }
  // A reload mid-send leaves the message's fate unknown. The item is recorded as
  // interrupted and never sent twice.
  if (queue.stage === 'sending') {
    const item = queue.items[queue.index];
    queue.results.push({ sourceId: cfImportSourceId(item), title: item.title, error: 'the page was reloaded while the message was being sent' });
    queue.index++;
    queue.stage = 'compose';
    await cfSaveImportQueue(queue);
  }
  await cfRunImport(queue);
}

// One pass starts one chat or waits. A wait ends when a started chat is finished, or on Pause, Resume or Stop.
// Each chat is started on a freshly loaded /new, and the replies of the earlier ones go on in the meantime.
async function cfRunImport(queue) {
  const live = cfImportLive = { queue, sending: '', composerUsed: false, wake: () => {} };
  syncInProgress = true;
  cfShowImportBar();
  if (queue.groups.length && !queue.groupIds) await cfPrepareImportGroups(queue);
  queue.active.forEach(entry => cfWatchImport(live, entry));
  for (;;) {
    const woken = new Promise(resolve => { live.wake = resolve; });
    const left = queue.items.length - queue.index;
    if (!queue.active.length && (!left || cfImportStopRequested())) {
      await cfFinishImportRun(queue);
      return;
    }
    if (left && !cfImportStopRequested() && !cfImportPauseReason()) {
      if (queue.batchSize > 0 && queue.index > queue.batchHeld && queue.index % queue.batchSize === 0) {
        queue.batchHeld = queue.index;
        await cfSaveImportQueue(queue);
        cfPauseImport('batch');
      } else if (queue.active.length < queue.parallel && !queue.active.some(entry => entry.unsaved)) {
        if (window.location.pathname !== '/new' || live.composerUsed) {
          await cfSaveImportQueue(queue);
          window.location.assign('/new');
          return;
        }
        await cfSendImport(live);
        continue;
      }
    }
    cfShowImportBar();
    await woken;
  }
}

// Sends the next chat of the queue. A Pause or Stop clicked before the transcript is attached leaves the chat unsent.
async function cfSendImport(live) {
  const queue = live.queue;
  const item = queue.items[queue.index];
  live.sending = item.title;
  cfShowImportBar();
  try {
    const source = await cfImportSource(item);
    if (cfImportStopRequested() || cfImportPauseReason()) return;
    live.composerUsed = true;
    // A shared chat is saved to the data folder first. An export of another account is already there.
    if (source.exportMarkdown) await cfSaveExport(await cfFreeExportName(source.sourceId, source.filename), source.exportMarkdown, null);

    const surfaceName = source.surface === 'cowork' ? 'Cowork' : 'Chat';
    let composer = await cfComposerReady(30000);
    if (!composer) throw new Error('the message composer did not appear within 30 seconds');
    if (!await cfSelectSurface(source.surface)) throw new Error(`the ${surfaceName} option was not found in the composer`);
    composer = await cfComposerReady(15000, source.surface);
    if (!composer) throw new Error(`the ${surfaceName} message composer did not appear within 15 seconds of choosing ${surfaceName}`);
    const draft = await cfImportDraftKind(composer);
    if (draft === 'other') {
      cfPauseImport('draft');
      return;
    }
    if (draft === 'import' && !await cfClearImportDraft(composer)) throw new Error('the unsent message of an earlier import was still in the message box after 10 seconds');
    const unset = await cfChooseModel(queue.model, queue.effort);
    if (unset) {
      queue.unset = unset;
      await cfSaveImportQueue(queue);
      cfPauseImport('model');
      return;
    }
    composer = await cfComposerReady(10000, source.surface);
    if (!composer) throw new Error(`the ${surfaceName} message composer disappeared after choosing the model`);
    await cfRememberImportDraft(source.prompt);
    if (!await cfAttachFile(composer, source.filename, source.attachMarkdown, source.attachFiles)) throw new Error('no attachment thumbnail appeared within 20 seconds');
    if (!cfInsertPrompt(composer.input, source.prompt)) throw new Error("the composer's insertText command returned false");

    queue.stage = 'sending';
    await cfSaveImportQueue(queue);
    // The send button stays disabled while the attachments upload, and a chat's saved files take longer
    const sendWaitMs = source.attachFiles && source.attachFiles.length ? 180000 : 60000;
    const missing = await cfSendWhenReady(sendWaitMs, source.prompt);
    if (missing) throw new Error(`not sent within ${sendWaitMs / 1000} seconds: ${missing}`);
    const chatId = await cfWaitForNewConversation(60000);
    if (!chatId) throw new Error('the page address did not change to a new chat or Cowork task within 60 seconds of sending');

    const entry = cfImportEntry(queue, item, source, chatId);
    queue.active.push(entry);
    queue.results.push({ sourceId: source.sourceId, title: item.title, chatId, filesUnread: source.filesUnread || 0 });
    queue.index++;
    queue.stage = 'compose';
    await cfSaveImportQueue(queue);
    cfWatchImport(live, entry);
    await cfRecordImported(source.sourceId, { chatId, title: item.title, via: item.migrated ? 'migration' : 'import', importedAt: entry.sentAt });
  } catch (e) {
    console.log('[IMPORT]', item.title, '-', e.message);
    if (queue.items[queue.index] === item) {
      queue.results.push({ sourceId: cfImportSourceId(item), title: item.title, error: e.message });
      queue.index++;
      queue.stage = 'compose';
      live.composerUsed = true;
      await cfSaveImportQueue(queue);
    }
  } finally {
    live.sending = '';
  }
}

function cfImportNoun(items) {
  if (items.every(item => item.migrated)) return 'chats from the other account';
  if (items.every(item => item.kind === 'cowork')) return 'Cowork chats';
  return 'shared chats';
}

async function cfFinishImportRun(queue) {
  await cfSaveImportQueue(null);
  const stopped = cfImportStopRequested() && queue.index < queue.items.length;
  cfClearImportFlags();
  cfImportLive = null;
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
  const waiting = done.filter(r => r.unanswered).length;
  if (waiting) message += ` ${waiting} ${waiting === 1 ? 'was' : 'were'} still being answered after ${CF_REPLY_WAIT_MS / 60000} minutes.`;
  const ungrouped = done.filter(r => r.ungrouped).length;
  if (queue.groupsFailed) message += ' The groups couldn\'t be recreated this time. Starting the import again tries them again.';
  else if (ungrouped) message += ` ${ungrouped} couldn't be placed in ${ungrouped === 1 ? 'its group' : 'their groups'} this time. Starting the import again tries again.`;
  cfImportRunFinish([message], stopped ? 'Stopped in the claude.ai tab.' : null, failed.map(r => `${r.title}: ${r.error}`));
  cfNotifyAction('import', message, [], failed.length > 0 || queue.groupsFailed || ungrouped > 0);
}
