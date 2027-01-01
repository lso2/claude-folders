// content/cf-page-exports.js
// Shows the progress of this tab's page exports on the page's export button.
// Globals: cfPageExports, cfPageExportButtonOf, cfPageExportLabel, cfDrawPageExport, cfSetPageExportLabel,
//          cfBeginPageExport, cfPageExportProgress, cfEndPageExport
// Depends on: content/cf-text.js (cfEscapeHtml), content/cf-tooltip.js, content/cf-routes.js (cfConversationRef),
//             content/cf-export.js (CF_SPIN_ICON), content/cf-export-state.js (cfExportKey, CF_EXPORT_VIEWS)
// Notes: docs/notes/content/cf-page-exports.js.md

// The button's label for each export in progress, by conversation (cfExportKey). The button is replaced during an export
// by Claude's page and by every folder data update (content/cf-data.js updateUI), and the new one gets its label here.
const cfPageExports = new Map();

// The export button while the page shows the conversation of ref, else null
function cfPageExportButtonOf(ref) {
  const open = cfConversationRef();
  return open && cfExportKey(open) === cfExportKey(ref) ? document.querySelector('[data-cf-page-export]') : null;
}

// null when no export of the conversation is in progress in this tab
function cfPageExportLabel(ref) {
  return cfPageExports.get(cfExportKey(ref)) || null;
}

// The busy look. A button that has it gets the new text only, and its spinner is not restarted.
function cfDrawPageExport(btn, label) {
  if (btn.dataset.cfExporting) {
    btn.querySelector('span').textContent = label;
    return;
  }
  btn.dataset.cfExporting = 'true';
  btn.disabled = true;
  btn.classList.remove('cf-state-show');
  btn.innerHTML = `${CF_SPIN_ICON}<span>${cfEscapeHtml(label)}</span>`;
  cfSetTooltip(btn, '');
}

function cfSetPageExportLabel(ref, label) {
  cfPageExports.set(cfExportKey(ref), label);
  const btn = cfPageExportButtonOf(ref);
  if (btn) cfDrawPageExport(btn, label);
}

// False when an export of the conversation is already in progress in this tab
function cfBeginPageExport(ref) {
  if (cfPageExportLabel(ref)) return false;
  cfSetPageExportLabel(ref, 'Exporting...');
  return true;
}

// saved: the number of the export's files saved so far
function cfPageExportProgress(ref, saved, total) {
  const label = `Exporting ${Math.floor((saved / total) * 100)}%`;
  if (label !== cfPageExportLabel(ref)) cfSetPageExportLabel(ref, label);
}

// The button goes back to Export with no state, as it is placed. cfRefreshPageExportButton puts the state on it.
function cfEndPageExport(ref) {
  cfPageExports.delete(cfExportKey(ref));
  const btn = cfPageExportButtonOf(ref);
  if (!btn) return;
  const view = CF_EXPORT_VIEWS.export;
  delete btn.dataset.cfExporting;
  delete btn.dataset.cfState;
  delete btn.dataset.cfFilename;
  btn.disabled = false;
  btn.innerHTML = `${view.icon()}<span>${cfEscapeHtml(view.label)}</span>`;
}
