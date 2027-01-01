// content/cf-export-state.js
// Decides whether the conversation open in this tab shows Export, Show in folder or Export Update.
// Globals: CF_EXPORT_VIEWS, cfExportStateRead, cfReplyWasRunning, cfExportKey, cfCurrentTurn, cfReadTurn,
//          cfFindExportOnDisk, cfExportStatus, cfExportFileStatus, cfExportUpdateTip, cfApplyExportState,
//          cfApplyKnownExportState, cfExportStatusAtClick, cfRefreshPageExportButton, cfOnExportRecorded, cfWatchExportFreshness
// Depends on: lib/export-state.js (loadExportRecord, adoptExportRecords), lib/chat-markdown.js (EXPORT_FORMAT),
//             lib/cowork-api.js (fetchCoworkNewestTurn), lib/chat-exporter.js,
//             content/cf-routes.js, content/cf-chat.js (icons), content/cf-tooltip.js, content/cf-reveal.js
//             (cfHelperReady), content/cf-page-exports.js, content/cf-export-check.js (CF_FILE_TIME_MARGIN_MS), content/cf-composer.js (CF_COMPOSER), inject.css (.cf-state-show)
// Notes: docs/notes/content/cf-export-state.js.md

// Label, icon and look of the page's export button in each state. current is an export that is up to
// date while the helper is missing: it reads Export and writes over the same file.
const CF_EXPORT_VIEWS = {
  export: { label: 'Export', icon: () => CF_EXPORT_ICON },
  current: { label: 'Export', icon: () => CF_EXPORT_ICON },
  show: { label: 'Show in folder', icon: () => CF_FOLDER_OPEN_ICON },
  update: { label: 'Export Update', icon: () => CF_EXPORT_UPDATE_ICON }
};

// The newest state read for a conversation: { key, promise, status }. The header is rendered
// several times while a page loads, and every placement of the button reuses this read.
let cfExportStateRead = null;
let cfReplyWasRunning = false;

function cfExportKey(ref) {
  return `${ref.kind}:${ref.id}`;
}

// The conversation's newest turn now: { mark, at }. A chat's mark is its current leaf message id,
// a Cowork session's mark its newest turn event number. at is that message's created_at.
async function cfCurrentTurn(ref) {
  const orgId = await window.chatExporter.getActiveOrganizationId();
  if (ref.kind === 'cowork') return (await fetchCoworkNewestTurn(ref.id, orgId)) || { mark: null, at: null };
  const res = await fetch(`/api/organizations/${orgId}/chat_conversations/${ref.id}`);
  if (!res.ok) throw new Error(`the conversation request returned ${res.status}`);
  const data = await res.json();
  const messages = Array.isArray(data.chat_messages) ? data.chat_messages : [];
  const leaf = messages.find(m => m.uuid === data.current_leaf_message_uuid);
  const at = leaf ? leaf.created_at : messages.map(m => m.created_at).filter(Boolean).sort().pop();
  return { mark: data.current_leaf_message_uuid || null, at: at || null };
}

// The current turn as { now }, or { error } when it could not be read
function cfReadTurn(ref) {
  return cfCurrentTurn(ref).then(now => ({ now }), error => ({ error }));
}

// The export's file in chats/. readable is false when the data folder cannot be read now. filename is the name in
// the export record, opened before the folder is listed. format is the file's EXPORT_FORMAT read from its start.
async function cfFindExportOnDisk(chatId, filename) {
  const res = await chrome.runtime.sendMessage({ action: 'findExport', chatId, filename: filename || null });
  if (!res || !res.success) return { readable: false };
  return { readable: true, filename: res.filename || null, lastModified: res.lastModified || null, format: res.format === undefined ? null : res.format };
}

// state: 'export', 'show', 'current' or 'update'. Show in folder needs the helper; without it an
// up-to-date export is 'current'.
async function cfExportStatus(ref) {
  const helperRead = cfHelperReady();
  const status = await cfExportFileStatus(ref);
  if (status.state === 'show' && !(await helperRead)) return { ...status, state: 'current' };
  return status;
}

// 'export', 'show' or 'update' from the files and the conversation. noFile is true when chats/ was read and has no
// export of it. A file in another format than EXPORT_FORMAT is
// 'update' with reason 'format': the file's own format when it was read, else the recorded one. A record of that
// file in EXPORT_FORMAT with a mark is up to date while the mark is the same. Otherwise the export is up to date
// while no message is newer than its file, and a file with no record of its own here is recorded with its time.
async function cfExportFileStatus(ref) {
  const record = await loadExportRecord(ref.id);
  // A record means the turn is needed unless the file is missing. It is read during the folder check.
  const turnRead = record ? cfReadTurn(ref) : null;
  const disk = await cfFindExportOnDisk(ref.id, record && record.filename);
  if (disk.readable && !disk.filename) return { state: 'export', noFile: true };
  if (!record && !disk.filename) return { state: 'export' };
  const filename = disk.filename || (record && record.filename) || null;
  // The file's own format when it was read, else the format recorded with its name. A record of a time alone has none.
  const format = disk.filename ? disk.format : (record && record.filename ? record.format : null);
  if (filename && format !== EXPORT_FORMAT) return { state: 'update', reason: 'format', filename };
  const turn = await (turnRead || cfReadTurn(ref));
  if (turn.error) {
    console.log('[EXPORT] Current state of', ref.id, 'not read:', turn.error.message);
    return { state: 'show', filename };
  }
  const now = turn.now;
  const known = !!(record && record.filename === filename && record.format === EXPORT_FORMAT);
  if (known && record.mark) return { state: now.mark && now.mark !== record.mark ? 'update' : 'show', filename };
  // The conversation's own time at the export is compared first. A record without it uses the file's time.
  const exportedAt = (known && record.sourceUpdatedAt) || disk.lastModified || (record && record.exportedAt);
  const newer = !!(now.at && exportedAt && Date.parse(now.at) > Date.parse(exportedAt));
  // A message close to the file's time can be missing from the file, and that file is not recorded as current
  const clear = !now.at || Date.parse(now.at) <= Date.parse(disk.lastModified || '') - CF_FILE_TIME_MARGIN_MS;
  if (!newer && !known && clear && disk.filename && disk.lastModified) {
    adoptExportRecords([{ chatId: ref.id, filename, mark: now.mark, format, exportedAt: disk.lastModified }])
      .catch(e => console.log('[EXPORT] Export file of', ref.id, 'not recorded:', e.message));
  }
  return { state: newer ? 'update' : 'show', filename };
}

function cfExportUpdateTip(status) {
  const target = status.filename ? `replaces ${status.filename}` : 'replaces its file';
  if (status.reason === 'format') return `This chat's export is missing some of its details or files. Clicking Export Update exports it again with message times, attachments, artifacts and files, and ${target} in the data folder.`;
  return `This chat has messages that are not in its export. Clicking Export Update exports it again and ${target} in the data folder.`;
}

function cfApplyExportState(btn, status) {
  const view = CF_EXPORT_VIEWS[status.state];
  btn.dataset.cfState = status.state;
  btn.dataset.cfFilename = status.filename || '';
  btn.innerHTML = `${view.icon()}<span>${cfEscapeHtml(view.label)}</span>`;
  btn.classList.toggle('cf-state-show', status.state === 'show');
  cfSetTooltip(btn, status.state === 'update' ? cfExportUpdateTip(status) : '');
}

// A button placed again for the same conversation gets its export in progress, or the state already read, before it
// is on the page
function cfApplyKnownExportState(btn, ref) {
  const label = cfPageExportLabel(ref);
  if (label) {
    cfDrawPageExport(btn, label);
    return;
  }
  const read = cfExportStateRead;
  if (read && read.status && read.key === cfExportKey(ref)) cfApplyExportState(btn, read.status);
}

// The conversation's state for a click on its button. A read in progress is waited for. null when none was read.
async function cfExportStatusAtClick(ref) {
  const read = cfExportStateRead;
  return read && read.key === cfExportKey(ref) ? read.promise.catch(() => null) : null;
}

// fresh starts a new read. Without it, a placement of the button reuses the read for this
// conversation, in progress or done. A disabled button is exporting and is left with its busy label.
async function cfRefreshPageExportButton(fresh) {
  const ref = cfConversationRef();
  if (!ref || ref.kind === 'share') return;
  const key = cfExportKey(ref);
  if (fresh || !cfExportStateRead || cfExportStateRead.key !== key) {
    const started = { key, status: null };
    started.promise = cfExportStatus(ref).then(status => {
      started.status = status;
      return status;
    });
    cfExportStateRead = started;
  }
  const read = cfExportStateRead;
  let status;
  try {
    status = await read.promise;
  } catch (e) {
    console.log('[EXPORT] Export state not read:', e.message);
    if (cfExportStateRead === read) cfExportStateRead = null;
    return;
  }
  // Skipped when a newer read started while this one ran, or when the tab shows another conversation now
  const current = cfConversationRef();
  if (cfExportStateRead !== read || !current || cfExportKey(current) !== key) return;
  const btn = document.querySelector('[data-cf-page-export]');
  if (btn && !btn.disabled) cfApplyExportState(btn, status);
}

// An export recorded in this tab for the conversation open here. Its file was just written with the conversation as
// the export read it, and the button shows that file: Show in folder with the helper asked again, or Export without
// the helper. The turn is not read again here. A session still running has newer turns by the end of its export, and
// those are compared when the reply ends, the tab is shown again or the page loads.
function cfOnExportRecorded(chatId, filename) {
  const ref = cfConversationRef();
  if (!ref || ref.kind === 'share' || ref.id !== chatId) return;
  const written = { key: cfExportKey(ref), status: null };
  written.promise = cfHelperReady(true).then(ready => {
    written.status = { state: ready ? 'show' : 'current', filename: filename || null };
    return written.status;
  });
  cfExportStateRead = written;
  cfRefreshPageExportButton();
}

// Called on every burst of page mutations. A reply that just ended made the chat longer.
function cfWatchExportFreshness() {
  const running = !!document.querySelector(CF_COMPOSER.stop);
  if (cfReplyWasRunning && !running) setTimeout(() => cfRefreshPageExportButton(true), 2000);
  cfReplyWasRunning = running;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') cfRefreshPageExportButton(true);
});
