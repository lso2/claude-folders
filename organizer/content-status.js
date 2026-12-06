// organizer/content-status.js
// Draws the status of the search's Chats list: its count line and its progress bar. Shared with the library.
// Globals: setContentSearchProgress, setContentSearchStage, showContentIndexProgress, renderContentSearchStatus
// Depends on: organizer/content-search.js (contentSearchState, contentSearchMode, contentSearchShownRows)
// Notes: docs/notes/organizer/content-status.js.md

// The bar under the heading while the exports are read for search. checked and total null: the count of files
// is not known yet, and the bar moves without a fill. done: the bar is hidden.
function setContentSearchProgress(checked, total, done) {
  const bar = document.getElementById('contentSearchProgress');
  const fill = bar.firstElementChild;
  const known = Number.isFinite(total) && total > 0;
  // While an update runs, a new search does not reset the count on the bar
  if (!done && !known && !bar.hidden && !bar.classList.contains('indeterminate')) return;
  bar.hidden = !!done;
  if (done) return;
  bar.classList.toggle('indeterminate', !known);
  fill.style.width = known ? `${Math.min(100, Math.round(checked / total * 100))}%` : '';
  if (known) {
    bar.setAttribute('aria-valuenow', String(checked));
    bar.setAttribute('aria-valuemax', String(total));
  } else {
    bar.removeAttribute('aria-valuenow');
    bar.removeAttribute('aria-valuemax');
  }
}

// The step shown in the status and the bar while the exports are searched
function setContentSearchStage(text, done, total) {
  if (!contentSearchState || contentSearchState.index) return;
  contentSearchState.stage = text;
  setContentSearchProgress(done, total, false);
  renderContentSearchStatus();
}

// The index update's progress (organizer/content-index.js refreshContentIndex)
function showContentIndexProgress(stage, done, total) {
  const files = `${done.toLocaleString()} of ${total.toLocaleString()} files`;
  setContentSearchStage(stage === 'load' ? `Loading the search index: ${files}` : `Reading the chat exports for search: ${files}`, done, total);
}

// The count of chats listed, with the step of the search while it runs, its failure, or the export files not read
function renderContentSearchStatus() {
  const state = contentSearchState;
  if (!state) return;
  const status = document.getElementById('contentSearchStatus');
  const n = contentSearchShownRows(state).length;
  const by = contentSearchMode === 'title' ? ' by title' : contentSearchMode === 'content' ? ' by exported text' : '';
  const count = (n === 0 ? 'No chat matches' : n === 1 ? '1 chat matches' : `${n.toLocaleString()} chats match`) + by;
  const titleOnly = contentSearchMode === 'all' ? `${count} by title` : count;
  const index = state.index;
  const failed = index && !index.success;
  // Without folder access the folder button is beside the count, and the status shows the count alone
  const blocked = failed && ['no-folder', 'permission', 'unreadable'].includes(index.code);
  document.getElementById('contentSearchAccess').hidden = !blocked;
  if (blocked) status.textContent = titleOnly;
  else if (!index) status.textContent = `${titleOnly}. ${state.stage || 'Reading the chat exports for search...'}`;
  else if (failed) status.textContent = `${titleOnly}. The exports were not searched: ${index.error}`;
  else if (index.unread) status.textContent = `${count}. ${index.unread.toLocaleString()} export ${index.unread === 1 ? 'file was' : 'files were'} not read: ${index.firstError}`;
  else status.textContent = count;
}
