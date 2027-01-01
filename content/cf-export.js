// content/cf-export.js
// Exports the chat, shared chat or Cowork session open in this tab.
// Globals: CF_EXPORT_RETRY_TEXT, CF_SPIN_ICON, cfSetButtonBusy, cfExportTarget, cfPageExportClick, cfExportPage,
//          cfShareProjectName, handleExportSharePage
// Depends on: lib/chat-exporter.js, lib/share-snapshots.js, lib/chat-markdown.js,
//             lib/cowork-export.js, content/cf-disk.js, content/cf-export-files.js, content/cf-export-filing.js, content/cf-notify.js, content/cf-reveal.js,
//             content/cf-export-state.js, content/cf-page-exports.js, content/cf-routes.js (cfCurrentChatTitle)
// Notes: docs/notes/content/cf-export.js.md

// The notice of an export that did not finish. The reason goes to the console.
const CF_EXPORT_RETRY_TEXT = 'This export didn\'t finish. Please try again in a moment.';
const CF_SPIN_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="spin"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>';

// Returns the function that puts the button back the way it was
function cfSetButtonBusy(btn, label) {
  const original = btn.innerHTML;
  btn.innerHTML = `${CF_SPIN_ICON}<span>${cfEscapeHtml(label)}</span>`;
  btn.disabled = true;
  return () => {
    btn.innerHTML = original;
    btn.disabled = false;
  };
}

// The file an export is written to: the one the conversation's state names, else the one found in chats/ by its id,
// whatever title the conversation has now. Only a conversation with no file gets the name built from its title.
async function cfExportTarget(chatId, status, builtName) {
  if (status && status.filename) return status.filename;
  if (!status || !status.noFile) {
    const found = await chrome.runtime.sendMessage({ action: 'findExport', chatId }).catch((e) => {
      console.log('[EXPORT] Export file lookup failed:', e.message);
      return null;
    });
    if (found && found.success && found.filename) return found.filename;
  }
  return cfFreeExportName(chatId, builtName);
}

// The page's export button: Export, Show in folder or Export Update by its state. An up-to-date export
// without the helper (state current) and Export Update write over the conversation's file. The tab can show another
// conversation before the export is done, and everything after the click goes by ref. A recorded export starts a new
// state read (cfOnExportRecorded), applied once the export has ended.
async function cfPageExportClick(btn, ref) {
  const state = btn.dataset.cfState || null;
  if (state === 'show') {
    await cfRevealExport(ref.id, btn.dataset.cfFilename || null);
    return;
  }
  if (!cfBeginPageExport(ref)) return;
  const title = cfCurrentChatTitle();
  let exported = null;
  try {
    const status = await cfExportStatusAtClick(ref);
    // A click made before the state was read exports nothing when the file on disk is current. The button shows it next.
    if (state || !status || status.state !== 'show') exported = await cfExportPage(ref, title, status);
  } finally {
    cfEndPageExport(ref);
  }
  await cfRefreshPageExportButton();
  if (exported) await cfFileExportedChat(ref, exported.markdown, exported.sourceUpdatedAt);
}

// Exports the chat or Cowork session of ref: { markdown, sourceUpdatedAt } once its file is saved, else null.
// title names a chat with no name of its own. A Cowork session's own title is read for its export, and the Cowork
// endpoints are asked for the active organization, the one the page belongs to.
async function cfExportPage(ref, title, status) {
  if (!window.chatExporter) {
    console.log('[EXPORT] window.chatExporter is not on this page');
    showNotification('Export isn\'t ready on this page yet. Reload the page and try again.', true);
    return null;
  }
  try {
    const result = ref.kind === 'cowork'
      ? await exportCoworkSession(ref.id, null, await window.chatExporter.getActiveOrganizationId())
      : await window.chatExporter.exportPageChat(ref.id, title);
    if (!result.success) {
      console.log('[EXPORT]', ref.id, 'not exported:', result.error);
      showNotification(CF_EXPORT_RETRY_TEXT, true);
      return null;
    }
    const filename = await cfExportTarget(ref.id, status, result.filename);
    const out = await cfSaveExportFiles(filename, result.markdown, result.files,
      (number, total) => cfPageExportProgress(ref, number - 1, total));
    const saved = await cfSaveExport(filename, out.markdown, ref.id, result.mark, out.format, result.sourceUpdatedAt);
    cfReportSave(saved);
    return saved.saved ? { markdown: out.markdown, sourceUpdatedAt: result.sourceUpdatedAt } : null;
  } catch (e) {
    console.log('[EXPORT]', ref.id, 'not exported:', e.message);
    showNotification(CF_EXPORT_RETRY_TEXT, true);
    return null;
  }
}

// The project a snapshot was shared into, named for the export header
async function cfShareProjectName(orgId, projectId) {
  if (!projectId) return '';
  try {
    const projects = await listProjects(orgId);
    const match = projects.find(p => p.id === projectId);
    return match ? match.name : '';
  } catch (e) {
    return '';
  }
}

async function handleExportSharePage(btn, snapshotId) {
  const restore = cfSetButtonBusy(btn, 'Exporting...');
  try {
    const orgId = await window.chatExporter.getActiveOrganizationId();
    const snapshot = await fetchSnapshot(orgId, snapshotId);
    const projectName = await cfShareProjectName(orgId, snapshot.project_uuid);
    const markdown = snapshotToMarkdown(snapshot, projectName);
    const filename = await cfFreeExportName(snapshotId, generateExportFilename(snapshotId, snapshot.snapshot_name));
    cfReportSave(await cfSaveExport(filename, markdown, null));
  } catch (e) {
    console.log('[EXPORT] Shared chat not exported:', e.message);
    showNotification(CF_EXPORT_RETRY_TEXT, true);
  } finally {
    restore();
  }
}
