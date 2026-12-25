// content/cf-export-run.js
// Exports a list of stored chats to the data folder for folder, popup and sync exports.
// Globals: CF_EXPORT_FAILURE_TEXT, CF_EXPORT_NOT_READY_TEXT, CF_FOLDER_UNREAD_TEXT, CF_EXPORT_STOPPED_TEXT,
//          cfReadableOrgIds, cfReleaseForeignChats, cfExportChatList, cfDescribeExportOutcome, cfRunExportWithModal,
//          handleFolderExport
// Depends on: lib/chat-markdown.js (exportIdPrefix, EXPORT_FORMAT), lib/cowork-api.js (isCoworkSessionId),
//             lib/export-state.js (loadExportRecords, recordExportChecks, adoptExportRecords),
//             lib/chat-exporter.js, content/cf-export-check.js, content/cf-disk.js, content/cf-export-files.js, content/cf-export-records.js,
//             content/cf-notify.js, content/cf-run-state.js (cfRunStart, cfRunProgress, cfRunFinish), inject.css
// Notes: docs/notes/content/cf-export-run.js.md

// The plain reasons a chat did not produce a file, shown with the list of those chats (lib/run-failures.js cfFailureLine)
const CF_EXPORT_FAILURE_TEXT = {
  read: 'couldn\'t be read from claude.ai this time',
  save: 'couldn\'t be saved to your data folder this time',
  stopped: 'didn\'t finish exporting this time'
};
// The texts of a run that ended before its chats. The reasons go to the console.
const CF_EXPORT_NOT_READY_TEXT = 'Export isn\'t ready on this page yet. Reload the claude.ai tab and try again.';
const CF_FOLDER_UNREAD_TEXT = 'Your data folder couldn\'t be read just now. Please try again in a moment.';
const CF_EXPORT_STOPPED_TEXT = 'The export stopped before it finished. Starting it again skips the chats already exported.';

// The organizations this login can read. Null turns the organization filter off.
async function cfReadableOrgIds() {
  try {
    const orgs = await window.chatExporter.listAccessibleOrganizations();
    return orgs.length ? new Set(orgs.map(org => org.id)) : null;
  } catch (e) {
    console.log('[EXPORT] Could not list organizations:', e.message);
    return null;
  }
}

// Chats this login cannot read leave its folders when another account's data holds them
// (lib/accounts.js releaseForeignChats). The answer is { released, accounts: [{ label, count }] }.
async function cfReleaseForeignChats(ids) {
  if (!ids.length) return { released: 0, accounts: [] };
  try {
    const answer = await chrome.runtime.sendMessage({ action: 'releaseForeignChats', ids });
    if (answer && answer.success) return answer;
    console.log('[EXPORT] Chats of other accounts were not released:', (answer && answer.error) || 'the background answered nothing');
  } catch (e) {
    console.log('[EXPORT] Chats of other accounts were not released:', e.message);
  }
  return { released: 0, accounts: [] };
}

// Write access is checked before the first fetch. Chats current on disk, recorded as
// missing, or stored with an organization this login cannot read are counted before
// any export, and progress covers only the chats being exported. An outdated export on
// disk is exported again over its file and counted as updated. A file with no record in
// this browser is current when it is in EXPORT_FORMAT and was written after the chat's
// last activity, and it is recorded. A permission error during the run stops it, leaving
// the remaining chats for the next run.
// opts.rewriteAll: every export on disk is written again over its file, current or not (the popup's forced resync).
// opts.listedIds: the chats claude.ai listed in this sync. One recorded as missing earlier is tried again, and a forced
// resync tries every chat again.
// opts.waitIfPaused: awaited before each Cowork turn check and each chat, the sync's Pause (content/cf-sync-control.js).
// onCheck(text, chat): each step of the check, with the Cowork session being read for its newest turn, or null.
// onProgress(done, total, chat, detail, updating): detail is the event count while a Cowork session reads.
// updating is true when the chat's export is on disk and outdated, and its file is written again.
async function cfExportChatList(chats, options) {
  const opts = options || {};
  const onCheck = opts.onCheck || (() => {});
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const outcome = {
    total: chats.length, exported: 0, updated: 0, skipped: 0, empty: 0, unavailable: 0, knownMissing: 0, otherOrgs: 0,
    failed: 0, released: 0, releasedTo: [], reasons: new Map(), aborted: null, access: null, cancelled: false, files: [], failures: []
  };
  // failures lists each chat that did not produce a file under its plain reason, for the result's chat links
  // (lib/run-failures.js). kind is a key of CF_EXPORT_FAILURE_TEXT, and the raw reason goes to the console.
  const noteFailure = (kind, chat, raw) => {
    console.log('[EXPORT] Not exported:', String((chat && chat.id) || ''), String((chat && chat.title) || 'Untitled'), '-', raw || 'no reason returned');
    const key = CF_EXPORT_FAILURE_TEXT[kind];
    outcome.reasons.set(key, (outcome.reasons.get(key) || 0) + 1);
    if (chat) {
      const id = String(chat.id || '');
      outcome.failures.push({ id, title: String(chat.title || 'Untitled'), url: chat.url || `https://claude.ai/chat/${id}`, reason: key });
    }
  };
  if (!chats.length) return outcome;
  if (!window.chatExporter) {
    console.log('[EXPORT] window.chatExporter is not on this page');
    outcome.aborted = CF_EXPORT_NOT_READY_TEXT;
    return outcome;
  }

  const access = await cfCheckWriteAccess();
  if (!access.ok) {
    outcome.aborted = cfAccessProblemText(access);
    if (cfIsFolderRefusal(access)) {
      outcome.access = { code: access.code, folderName: access.folderName, permission: access.permission, error: access.error };
      cfPromptFolderAccess(access);
    }
    return outcome;
  }

  onCheck('Reading the file names in the chats folder...', null);
  const listing = opts.skipExisting === false ? { byPrefix: new Map(), files: 0, error: null } : await cfLoadExportedFiles();
  // A run without the file names writes every export on disk again as a new file
  if (listing.error) {
    console.log('[EXPORT] The chats folder was not listed:', listing.error);
    outcome.aborted = CF_FOLDER_UNREAD_TEXT;
    return outcome;
  }
  const onDiskFiles = listing.byPrefix;
  onCheck(`Checking ${plural(chats.length, 'chat')} against ${plural(listing.files, 'file')} on disk...`, null);
  const records = await loadExportRecords();
  const sharedFiles = cfSharedExportFiles(records);
  const again = await cfClearUnavailableChats(opts.rewriteAll ? chats.map(c => String((c && c.id) || '')) : (opts.listedIds || []));
  if (again) console.log('[EXPORT]', plural(again, 'chat'), 'recorded as missing earlier will be tried again');
  const unavailable = await cfLoadUnavailableChats();
  if (!opts.readableOrgIds) onCheck('Reading the organizations this login can read...', null);
  const readable = opts.readableOrgIds || await cfReadableOrgIds();

  // Chats this login cannot read: recorded as missing, stored with an organization it has no access to,
  // or absent from a listing that read every organization to the end (opts.notListed)
  const cannotRead = (chat) => {
    const chatId = String((chat && chat.id) || '');
    return !!(unavailable[chatId] || (readable && chat.orgId && !readable.has(chat.orgId)) || (opts.notListed && opts.notListed.has(chatId)));
  };
  const foreign = chats.filter(c => c && c.id && cannotRead(c)).map(c => String(c.id));
  if (foreign.length) onCheck(`Looking for ${plural(foreign.length, 'chat')} this login cannot read in the other accounts...`, null);
  const release = await cfReleaseForeignChats(foreign);
  outcome.released += release.released;
  outcome.releasedTo = release.accounts;
  const releasedIds = new Set(release.ids || []);

  const toExport = [];
  const onDisk = [];
  const turnQueue = [];
  const fileQueue = [];
  for (const chat of chats) {
    const chatId = String((chat && chat.id) || '');
    if (releasedIds.has(chatId)) continue;
    if (chatId.length < 8) {
      outcome.unavailable++;
      await cfMarkChatUnavailable(String((chat && chat.title) || 'Untitled'), 'stored record has no id');
      continue;
    }
    if (unavailable[chatId]) {
      outcome.knownMissing++;
      continue;
    }
    if (readable && chat.orgId && !readable.has(chat.orgId)) {
      outcome.otherOrgs++;
      continue;
    }
    const names = onDiskFiles.get(exportIdPrefix(chatId).toLowerCase());
    if (names && (!cfRecordSettles(records[chatId], names) || sharedFiles.has(records[chatId].filename))) {
      fileQueue.push({ chat, names });
      continue;
    }
    if (names && !opts.rewriteAll) {
      const state = cfExportCheck(chat, records[chatId]);
      if (state === 'current') {
        outcome.skipped++;
        onDisk.push(chatId);
        continue;
      }
      if (state === 'turn') {
        turnQueue.push({ chat, record: records[chatId], names });
        continue;
      }
    }
    toExport.push({ chat, target: names ? cfOutdatedTarget(records[chatId], names) : null });
  }
  // The files of chats with no settling record are read for their time, format and chat id. A current one is recorded with the
  // chat's leaf message id. A Cowork session's file holds no turn number, and its record gets no mark.
  const fileRead = await cfReadExportStamps(fileQueue.flatMap(entry => entry.names), opts, onCheck);
  if (fileRead.error) {
    console.log('[EXPORT] The export files were not read:', fileRead.error);
    outcome.aborted = CF_FOLDER_UNREAD_TEXT;
    return outcome;
  }
  if (fileRead.cancelled) {
    outcome.cancelled = true;
    return outcome;
  }
  const adopted = [];
  for (const entry of fileQueue) {
    const chatId = String(entry.chat.id);
    const own = cfOwnExportFiles(chatId, entry.names, fileRead.stamps);
    const newest = cfNewestFile(own, fileRead.stamps);
    if (!opts.rewriteAll && cfFileIsCurrent(entry.chat, newest)) {
      outcome.skipped++;
      adopted.push({ chatId, filename: newest.filename, mark: isCoworkSessionId(chatId) ? null : (entry.chat.mark || null),
        format: EXPORT_FORMAT, exportedAt: newest.lastModified });
      continue;
    }
    toExport.push({ chat: entry.chat, target: newest ? newest.filename : (own[0] || null) });
  }
  await adoptExportRecords(adopted).catch(e => console.log('[EXPORT] Records of', adopted.length, 'current files not written:', e.message));
  const turns = await cfCheckNewestTurns(turnQueue, opts, onCheck);
  for (const entry of turnQueue) {
    const chatId = String(entry.chat.id);
    if (!turns.changed.has(chatId)) continue;
    if (turns.changed.get(chatId)) {
      toExport.push({ chat: entry.chat, target: cfOutdatedTarget(entry.record, entry.names) });
    } else {
      outcome.skipped++;
      onDisk.push(chatId);
    }
  }
  await cfMarkChatsExported(onDisk);
  await recordExportChecks(turns.checks).catch(e => console.log('[EXPORT] Turn checks not recorded:', e.message));
  if (turns.checks.length) console.log('[EXPORT]', turns.checks.length, 'Cowork sessions read for their newest turn are current on disk');
  const updates = toExport.filter(entry => entry.target).length;
  console.log('[EXPORT] Checked', chats.length, 'chats:', toExport.length - updates, 'to export,', updates, 'outdated on disk to update,', outcome.skipped, 'current on disk,',
    adopted.length, 'of them recorded from', fileQueue.length, 'files with no record in this browser,',
    outcome.knownMissing, 'recorded as missing,', outcome.otherOrgs, 'in organizations this login cannot read,',
    outcome.released, 'moved to the accounts that hold them');
  // Stop during the check ends the run before the first export
  if (opts.isCancelled && opts.isCancelled()) {
    outcome.cancelled = true;
    return outcome;
  }

  const newlyMissing = [];
  for (let i = 0; i < toExport.length; i++) {
    if (opts.waitIfPaused) await opts.waitIfPaused();
    if (opts.isCancelled && opts.isCancelled()) {
      outcome.cancelled = true;
      break;
    }
    const { chat, target } = toExport[i];
    const chatId = String(chat.id);
    const chatTitle = String(chat.title || 'Untitled');
    if (opts.onProgress) opts.onProgress(i + 1, toExport.length, chat, '', !!target);

    try {
      const started = performance.now();
      const result = await window.chatExporter.exportChatById(chatId, chatTitle, cfOrgIdFor(chat),
        opts.onProgress ? (detail) => opts.onProgress(i + 1, toExport.length, chat, detail, !!target) : null);
      const read = Math.round(performance.now() - started);
      if (result.success && result.markdown) {
        const filename = target || await cfFreeExportName(chatId, result.filename);
        const writing = performance.now();
        const out = await cfSaveExportFiles(filename, result.markdown, result.files, opts.onProgress
          ? (done, total) => opts.onProgress(i + 1, toExport.length, chat, `file ${done} of ${total}`, !!target) : null);
        const written = await cfWriteExport(filename, out.markdown);
        console.log(`[EXPORT] ${i + 1} of ${toExport.length} ${chatId}: read in ${read} ms, ${Math.round(out.markdown.length / 1024)} KB and ${out.files.stored} files written to ${filename} in ${Math.round(performance.now() - writing)} ms`);
        if (written.success) {
          if (target) outcome.updated++;
          else outcome.exported++;
          outcome.files.push(filename);
          await markChatAsExported(chatId, { filename, mark: result.mark, format: out.format, sourceUpdatedAt: result.sourceUpdatedAt });
        } else if (cfIsFolderRefusal(written)) {
          outcome.aborted = cfFolderAccessMessage(written);
          outcome.access = { code: written.code, folderName: written.folderName, permission: written.permission, error: written.error };
          cfPromptFolderAccess(written);
          break;
        } else {
          outcome.failed++;
          noteFailure('save', chat, written.error);
        }
      } else {
        const reason = result.error || 'no markdown returned';
        console.log(`[EXPORT] ${i + 1} of ${toExport.length} ${chatId}: not read after ${read} ms: ${reason}`);
        if (/no messages/i.test(reason)) {
          outcome.empty++;
        } else if (/in any of the \d+ readable organizations|^Cowork endpoint returned 404/i.test(reason)) {
          outcome.unavailable++;
          newlyMissing.push(chatId);
          await cfMarkChatUnavailable(chatId, reason);
        } else {
          outcome.failed++;
          noteFailure('read', chat, reason);
        }
      }
    } catch (e) {
      outcome.failed++;
      noteFailure('stopped', chat, `${e.name}: ${e.message}`);
    }
    await new Promise(r => setTimeout(r, opts.delayMs || 300));
  }

  // Chats found missing in this run leave the folders too when another account holds them
  const late = await cfReleaseForeignChats(newlyMissing);
  if (late.released) {
    outcome.released += late.released;
    outcome.unavailable -= late.released;
    late.accounts.forEach(a => {
      const known = outcome.releasedTo.find(x => x.label === a.label);
      if (known) known.count += a.count;
      else outcome.releasedTo.push({ ...a });
    });
  }

  if (outcome.reasons.size) {
    console.log('[EXPORT] Export outcomes by reason:', Array.from(outcome.reasons.entries()).map(([r, n]) => n + ' x ' + r).join(' | '));
  }
  return outcome;
}

function cfDescribeExportOutcome(outcome) {
  const parts = [`${outcome.exported} exported`];
  if (outcome.updated) parts.push(`${outcome.updated} updated`);
  if (outcome.skipped) parts.push(`${outcome.skipped} already on disk and current`);
  if (outcome.empty) parts.push(`${outcome.empty} empty`);
  if (outcome.unavailable) parts.push(`${outcome.unavailable} not found on the account`);
  if (outcome.otherOrgs) parts.push(`${outcome.otherOrgs} in organizations this login cannot read`);
  if (outcome.released) parts.push(`${outcome.released} moved to the account that holds them`);
  if (outcome.failed) parts.push(`${outcome.failed} not exported this time`);
  return parts.join(', ');
}

async function cfRunExportWithModal(chats, title) {
  document.querySelector('.export-progress-modal')?.remove();
  const modal = document.createElement('div');
  modal.className = 'export-progress-modal';
  modal.innerHTML = `
    <div class="export-progress-content">
      <div class="export-progress-title">${cfEscapeHtml(title)}</div>
      <div class="export-progress-bar-container">
        <div class="export-progress-bar" style="width: 0%"></div>
      </div>
      <div class="export-progress-text">Checking folder access...</div>
      <div class="export-progress-current"></div>
      <button class="export-cancel-btn">Cancel</button>
    </div>
  `;
  document.body.appendChild(modal);

  let cancelled = false;
  modal.querySelector('.export-cancel-btn').addEventListener('click', () => {
    cancelled = true;
    modal.remove();
  });
  const bar = modal.querySelector('.export-progress-bar');
  const text = modal.querySelector('.export-progress-text');
  const current = modal.querySelector('.export-progress-current');

  cfRunStart('export', title);
  let outcome = null;
  try {
    outcome = await cfExportChatList(chats, {
      isCancelled: () => cancelled,
      onCheck: (step, chat) => {
        text.textContent = step;
        current.textContent = chat ? (chat.title || 'Untitled') : '';
        cfRunProgress(chat ? `${step}: ${chat.title || 'Untitled'}` : step);
      },
      onProgress: (done, total, chat, detail, updating) => {
        bar.style.width = `${Math.round(done / total * 100)}%`;
        text.textContent = `${updating ? 'Updating' : 'Exporting'} ${done} of ${total}` + (detail ? `, ${detail}` : '');
        current.textContent = chat.folderName ? `${chat.folderName}: ${chat.title || 'Untitled'}` : (chat.title || 'Untitled');
        cfRunProgress(`${text.textContent}: ${chat.title || 'Untitled'}`);
      }
    });
  } catch (e) {
    console.log('[EXPORT] Export stopped by an exception:', `${e.name}: ${e.message}`);
    cfRunFinish([], [], CF_EXPORT_STOPPED_TEXT);
    modal.remove();
    showNotification(CF_EXPORT_STOPPED_TEXT, true);
    return null;
  }
  cfRunFinish([cfDescribeExportOutcome(outcome)], outcome.files, outcome.aborted || (outcome.cancelled ? 'Canceled in the claude.ai tab.' : null), outcome.failures);

  modal.remove();
  // A folder refusal already has its notice (cfPromptFolderAccess)
  if (outcome.aborted) {
    if (!outcome.access) showNotification(outcome.aborted, true);
  } else if (outcome.cancelled) {
    showNotification('Export cancelled: ' + cfDescribeExportOutcome(outcome));
  } else {
    showNotification('Export complete: ' + cfDescribeExportOutcome(outcome), outcome.failed > 0);
  }
  return outcome;
}

async function handleFolderExport(folderId) {
  const folder = folders.find(f => f.id === folderId);
  if (!folder || !folder.chats?.length) {
    showNotification('No chats in this folder to export', true);
    return;
  }
  const count = folder.chats.length;
  const confirmed = await cfConfirm(
    `Export ${count} chat${count === 1 ? '' : 's'} from "${folder.name}"?`,
    'Each chat is saved as markdown in the chats folder of your data folder. Exports on disk are written again when the chat has a newer message than its export, or the export is in an older format. Current exports are skipped.',
    'Export'
  );
  if (confirmed) await cfRunExportWithModal(folder.chats, `Exporting: ${folder.name}`);
}
