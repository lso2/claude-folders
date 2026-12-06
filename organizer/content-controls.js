// organizer/content-controls.js
// Runs the controls around the search's Chats list: the mode buttons, the collapse button, Show more and the folder button.
// Shared with the library.
// Globals: setContentSearchMode, setContentSearchCollapsed
// Depends on: organizer/content-search.js (contentSearchState, contentSearchMode, contentSearchCollapsed, CONTENT_SEARCH_PAGE,
//             contentSearchSeq, renderContentSearch, fillContentSnippets), the page's host file (cfHostOpenFolderAccess)
// Notes: docs/notes/organizer/content-controls.js.md

// The mode buttons show which is chosen; the list and the folder grid are drawn again for it
function setContentSearchMode(mode) {
  contentSearchMode = mode;
  document.querySelectorAll('#contentSearch .content-search-mode').forEach(btn => {
    const on = btn.dataset.mode === mode;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  if (!contentSearchState) return;
  contentSearchState.shown = CONTENT_SEARCH_PAGE;
  renderContentSearch();
  fillContentSnippets(contentSearchSeq);
}

function setContentSearchCollapsed(collapsed) {
  contentSearchCollapsed = collapsed;
  const btn = document.getElementById('contentSearchCollapse');
  const label = collapsed ? 'Expand the chat list' : 'Collapse the chat list';
  document.getElementById('contentSearchBody').hidden = collapsed;
  document.getElementById('contentSearch').classList.toggle('collapsed', collapsed);
  btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  btn.setAttribute('aria-label', label);
  btn.title = label;
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('#contentSearch .content-search-mode').forEach(btn => {
    btn.addEventListener('click', () => setContentSearchMode(btn.dataset.mode));
  });
  document.getElementById('contentSearchCollapse')?.addEventListener('click', () => setContentSearchCollapsed(!contentSearchCollapsed));
  document.getElementById('contentSearchMore')?.addEventListener('click', () => {
    if (!contentSearchState) return;
    contentSearchState.shown += CONTENT_SEARCH_PAGE;
    renderContentSearch();
    fillContentSnippets(contentSearchSeq);
  });
  document.getElementById('contentSearchAccess')?.addEventListener('click', () => {
    cfHostOpenFolderAccess();
  });
});
