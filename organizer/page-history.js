// organizer/page-history.js
// Updates the page's address and the browser history to match the view shown: the folder list, a folder, the analytics
// or a chat. Back and Forward show the view of their entry again. Shared with the offline library.
// Globals: pageHistoryRestoring, pageScrollTop, pageViewState, pageViewUrl, pageStateOfUrl, notePageView,
//          restorePageView, startPageHistory
// Depends on: organizer/chat-view.js (chatViewState, showChatView), organizer/folders.js (openFolder),
//             organizer/view-controls.js (showFolderListView), organizer/analytics.js (showAnalyticsView),
//             organizer/accounts.js (viewFolders), the page's state (currentFolder)
// Notes: docs/notes/organizer/page-history.js.md

// True while Back or Forward shows a view: the entry already holds that view
let pageHistoryRestoring = false;
// The main column's scroll position, read at each scroll event. A switch of view reads it before its own scrolling.
let pageScrollTop = 0;

// { view: 'chat' | 'folder' | 'analytics' | 'list', id } of the view shown
function pageViewState() {
  if (chatViewState.chatId) return { view: 'chat', id: chatViewState.chatId };
  if (!document.getElementById('analyticsView').classList.contains('hidden')) return { view: 'analytics', id: '' };
  if (currentFolder && !document.getElementById('folderDetailView').classList.contains('hidden')) return { view: 'folder', id: currentFolder.id };
  return { view: 'list', id: '' };
}

// ?chat=<id> for a chat and ?folder=<id> for a folder. The folder list and the analytics have no query.
function pageViewUrl(state) {
  if (state.view === 'chat') return `${location.pathname}?chat=${encodeURIComponent(state.id)}`;
  if (state.view === 'folder') return `${location.pathname}?folder=${encodeURIComponent(state.id)}`;
  return location.pathname;
}

// The view given by the address, for an entry with no state
function pageStateOfUrl() {
  const params = new URLSearchParams(location.search);
  if (params.get('chat')) return { view: 'chat', id: params.get('chat') };
  if (params.get('folder')) return { view: 'folder', id: params.get('folder') };
  return { view: 'list', id: '' };
}

// Runs after each switch of view. Opening or leaving a chat adds a history entry, and pressing Back then shows the
// view before it at its scroll position. Any other switch replaces the entry's address with the view's own.
function notePageView() {
  if (pageHistoryRestoring) return;
  const state = pageViewState();
  const prev = history.state;
  if (prev && prev.view === state.view && prev.id === state.id) return;
  if (prev && (state.view === 'chat' || prev.view === 'chat')) {
    history.replaceState({ ...prev, scroll: pageScrollTop }, '');
    history.pushState(state, '', pageViewUrl(state));
  } else {
    history.replaceState(state, '', pageViewUrl(state));
  }
}

// Shows the view of a history entry. For a folder the page does not show, the folder list is shown. The folder list, a
// folder and the analytics are scrolled to where they were left; a chat is read again and starts at its top.
function restorePageView(state) {
  pageHistoryRestoring = true;
  try {
    if (state.view === 'chat') showChatView(state.id, '');
    else if (state.view === 'folder' && viewFolders.some(f => f.id === state.id)) openFolder(state.id);
    else if (state.view === 'analytics') showAnalyticsView();
    else showFolderListView();
  } finally {
    pageHistoryRestoring = false;
  }
  if (state.view !== 'chat' && state.scroll) requestAnimationFrame(() => { document.getElementById('mainContent').scrollTop = state.scroll; });
}

// Runs once the first view is shown: the entry gets that view's state, and Back and Forward show their entries' views
function startPageHistory() {
  const state = pageViewState();
  history.replaceState(state, '', pageViewUrl(state));
  window.addEventListener('popstate', (e) => restorePageView(e.state || pageStateOfUrl()));
  document.getElementById('mainContent').addEventListener('scroll', (e) => { pageScrollTop = e.target.scrollTop; }, { passive: true });
}
