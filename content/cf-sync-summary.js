// content/cf-sync-summary.js
// Words the result of a sync and shows it in the summary modal on Claude's page.
// Globals: cfSyncSummaryLines, showSyncSuccessModal
// Depends on: content/cf-text.js (cfEscapeHtml), lib/run-failures.js (cfFailureLine, cfRenderRunLines),
//             content/cf-disk.js (cfFolderAccessMessage)
// Notes: docs/notes/content/cf-sync-summary.js.md

// The same sentences go to the modal and to the run record the popup and organizer show (content/cf-sync.js).
// incomplete is true when an organization's chat list was not read to its end.
// lines: the counts. details: the organizations and the failure reasons. sublines: the sub-items under a line, keyed
// by the line's text, such as the Cowork and Claude Code session counts under the account's total.
// libraryWritten: the background's answer for data.js (background.js scrapedChats), null when nothing was sent.
// coworkCount and codeCount: the Cowork and Claude Code sessions in the total.
function cfSyncSummaryLines(totalChats, scannedTotal, outcome, orgSummaries, coworkCount, libraryWritten, codeCount) {
  const result = outcome || { exported: 0, updated: 0, skipped: 0, empty: 0, unavailable: 0, failed: 0, reasons: new Map(), aborted: null };
  const orgLines = (orgSummaries || []).filter(org => org && !org.error).map(org => `${org.name}: ${org.accountTotal}`);
  const lines = [];
  const total = scannedTotal ? ` of ${scannedTotal}${orgLines.length > 1 ? ` across ${orgLines.length} organizations` : ' on the account'}` : '';
  const imported = `${totalChats} new chats imported${total}`;
  lines.push(imported);
  const sessions = [];
  if (coworkCount > 0) sessions.push(`${coworkCount} Cowork session${coworkCount === 1 ? '' : 's'}`);
  if (codeCount > 0) sessions.push(`${codeCount} Claude Code session${codeCount === 1 ? '' : 's'}`);
  const sublines = sessions.length ? { [imported]: sessions } : {};
  lines.push(`${result.exported} exported to markdown`);
  // Exports in an older or unrecorded format, or behind the chat's newest message, are written again (content/cf-export-run.js)
  if (result.updated > 0) lines.push(`${result.updated} outdated export${result.updated === 1 ? '' : 's'} updated`);
  if (result.skipped > 0) lines.push(`${result.skipped} already exported and current (skipped)`);
  if (result.empty > 0) lines.push(`${result.empty} empty chats (no content)`);
  if (result.unavailable > 0) lines.push(`${result.unavailable} not found on the account`);
  if (result.otherOrgs > 0) lines.push(`${result.otherOrgs} in organizations this login cannot read`);
  // Chats another account holds left this login's folders in this run (lib/accounts.js releaseForeignChats)
  (result.releasedTo || []).forEach(a => lines.push(`${a.count} chat${a.count === 1 ? '' : 's'} of ${a.label} now listed only under that account`));
  if (result.failed > 0) lines.push(`${result.failed} not exported this time. The next sync tries ${result.failed === 1 ? 'it' : 'them'} again.`);
  if (libraryWritten === true) lines.push('Offline library updated');
  if (libraryWritten === false) lines.push('Offline library not updated this time');

  // The organizations whose conversation list was not read, or not to its end. The reasons are in the console.
  const unlisted = (orgSummaries || []).filter(org => org && (org.error || org.incomplete)).map(org => org.name);
  if (unlisted.length) lines.push(`The chat list of ${unlisted.join(', ')} wasn't read to the end this time. The next sync reads it again.`);

  const details = orgLines.length > 1 ? orgLines.slice() : [];
  // Stopped for folder access, the reason is the window's own message and the run record's error (content/cf-sync.js).
  // aborted and the reasons are plain sentences (content/cf-export-run.js).
  if (result.aborted && !result.access) details.push(result.aborted);
  Array.from((result.reasons || new Map()).entries())
    .sort((a, b) => b[1] - a[1])
    .forEach(([reason, count]) => details.push(cfFailureLine(count, reason)));
  return { lines, details, failures: result.failures || [], sublines, incomplete: unlisted.length > 0 };
}

// access: { code, folderName, permission } when the exports stopped for folder access. The window then shows the
// data folder's state.
function showSyncSuccessModal(summary, access) {
  const blocked = access ? cfFolderAccessMessage(access) : null;
  document.getElementById('cf-sync-progress')?.remove();
  document.querySelector('.sync-success-modal')?.remove();

  const modal = document.createElement('div');
  modal.className = 'sync-success-modal';
  modal.innerHTML = `
    <div style="position: fixed; inset: 0; background: rgba(0,0,0,0.7); z-index: 100000; display: flex; align-items: center; justify-content: center;">
      <div style="background: #2a2a28; border: 1px solid #3d3d3a; border-radius: 0; padding: 32px; max-width: 400px; text-align: center; box-shadow: 0 8px 32px rgba(0,0,0,0.5); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <div style="width: 64px; height: 64px; background: ${blocked ? 'var(--cf-orange)' : '#059669'}; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 20px;">
          ${blocked
            ? '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3" stroke-linecap="round"><path d="M12 6v8M12 18h.01"/></svg>'
            : '<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="3"><path d="M20 6L9 17l-5-5"/></svg>'}
        </div>
        <h2 style="color: #e8e6e3; margin: 0 0 12px; font-size: 24px;">${blocked ? 'Folder access needed' : (summary.incomplete ? 'Sync incomplete' : 'Sync complete')}</h2>
        ${blocked ? `<div style="color: #e8e6e3; font-size: 15px; line-height: 1.6; margin-bottom: 16px;">${cfEscapeHtml(blocked)}</div>` : ''}
        <div style="color: #e8e6e3; font-size: 15px; line-height: 1.6; margin-bottom: 24px;">
          ${summary.lines.map(line => `<div style="margin-bottom: 8px;">${cfEscapeHtml(line)}${((summary.sublines || {})[line] || [])
            .map(sub => `<div style="margin-top: 2px; font-size: 13px; color: #b7b5a9;">${cfEscapeHtml(sub)}</div>`).join('')}</div>`).join('')}
          ${summary.details.length || summary.failures.length ? `
            <ul class="cf-sync-details" style="margin: 12px 0 0; padding: 12px 0 0; border-top: 1px solid #3d3d3a; color: #9c9a92; font-size: 13px; text-align: left; list-style: none;"></ul>` : ''}
        </div>
        <button id="syncSuccessClose" style="background: var(--cf-orange); border: none; color: #ffffff; padding: 12px 32px; border-radius: 8px; font-size: 15px; font-weight: 600; cursor: pointer;">${blocked ? 'Close' : 'Done'}</button>
      </div>
    </div>
  `;
  // Each failure reason opens the list of its chats, as links (lib/run-failures.js)
  const details = modal.querySelector('.cf-sync-details');
  if (details) cfRenderRunLines(details, summary.details, summary.failures);
  document.body.appendChild(modal);
  modal.querySelector('#syncSuccessClose').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', (e) => {
    if (e.target === modal.firstElementChild) modal.remove();
  });
}
