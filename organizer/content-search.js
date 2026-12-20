// organizer/content-search.js
// Lists the chats of the account view, or of the open folder, whose title or exported text holds every part of the search box text.
// Globals: CONTENT_SEARCH_MIN, CONTENT_SEARCH_PAGE, CONTENT_SEARCH_WAIT_MS, contentMatchChatIds, contentSearchSeq, contentSearchTimer,
//          contentSearchState, contentSearchMode, contentSearchCollapsed, contentSearchInFolder, contentExportedPrefixes,
//          contentHelperAsked, scheduleContentSearch, runContentSearch, findContentFiles, contentSearchRows, contentSearchFolders,
//          setSearchScope, refreshContentSearchRows, contentSearchShownRows, renderContentSearch, contentReadExport, fillContentSnippets,
//          loadContentExports, askContentHelper
// Depends on: organizer/ content-index.js, content-match.js, content-status.js, content-sort.js, content-rows.js, content-snippet.js,
//             chat-rows.js, folders.js; lib/ search-words.js, chat-markdown.js, html-escape.js; the page's state (viewFolders,
//             currentFolder) and host file (cfHostReadExport, cfHostHelperReady). Shared with the library.
// Notes: docs/notes/organizer/content-search.js.md

// Characters typed before chats are listed, rows shown at first and added by Show more, and the pause after typing
const CONTENT_SEARCH_MIN = 1;
const CONTENT_SEARCH_PAGE = 50;
const CONTENT_SEARCH_WAIT_MS = 250;
// Ids of the listed chats. organizer/folders.js shows the folders holding them.
let contentMatchChatIds = new Set();
let contentSearchSeq = 0;
let contentSearchTimer = null;
// The last search: { text, parts, matched, rows, shown, index, stage }. parts: the search box text's parts
// (lib/search-words.js cfSearchParts). matched: the names of the export files holding every part, null until the exports
// are searched. index: the search of the exports' answer, null while it runs. stage: the step shown while it runs.
let contentSearchState = null;
// The matches listed: 'all', 'title' or 'content'. Every page load starts on 'all'.
let contentSearchMode = 'all';
// The list and its Show more button are hidden while collapsed; the heading and status stay
let contentSearchCollapsed = false;
// True while a folder is open: the search lists that folder's chats (setSearchScope)
let contentSearchInFolder = false;
// The lowercase id prefixes of the chats with an export (organizer/chat-rows.js loadExportedPrefixes)
let contentExportedPrefixes = new Set();
let contentHelperAsked = false;

function scheduleContentSearch(term) {
  clearTimeout(contentSearchTimer);
  contentSearchTimer = setTimeout(() => runContentSearch(term), CONTENT_SEARCH_WAIT_MS);
}

// Title matches are listed first. Matches in the exported text are added when the exports are searched.
async function runContentSearch(term) {
  const seq = ++contentSearchSeq;
  const text = String(term || '').trim();
  const parts = cfSearchParts(text);
  const section = document.getElementById('contentSearch');
  if (text.length < CONTENT_SEARCH_MIN || !parts.length) {
    section.hidden = true;
    contentSearchState = null;
    contentMatchChatIds = new Set();
    setContentSearchProgress(null, null, true);
    return;
  }
  askContentHelper();
  contentSearchState = { text, parts, matched: null, rows: contentSearchRows(parts, null), shown: CONTENT_SEARCH_PAGE, index: null, stage: '' };
  section.hidden = false;
  renderContentSearch();
  loadContentExports();
  // An index already up to date answers with no wait, and the bar is hidden again before it is drawn
  setContentSearchProgress(null, null, false);
  // One index update serves every search typed while it runs. Its progress appears in the status of the search on
  // screen, whichever search started the update.
  const index = await refreshContentIndex(showContentIndexProgress);
  if (seq !== contentSearchSeq) return;
  const found = index.success ? await findContentFiles(parts, seq, index) : index;
  if (found === null) return;
  setContentSearchProgress(null, null, true);
  contentSearchState.index = found;
  // The status line words a failure and the files not read plainly (organizer/content-status.js). Their reasons are
  // logged here, once per search.
  if (!found.success) console.log('[SEARCH] The exports were not searched:', found.code || 'no code', found.error || 'no reason');
  else if (found.unread) console.log('[SEARCH] Export files not read:', found.unread, 'The first reason:', found.firstError);
  if (found.success) {
    contentSearchState.matched = new Set(found.matched);
    contentSearchState.rows = contentSearchRows(parts, contentSearchState.matched);
  }
  renderContentSearch();
  fillContentSnippets(seq);
}

// The export files whose text holds every part: the words in memory first, then the files' text for a part with
// spaces (organizer/content-match.js). index: the index update's answer. Resolves to { success, matched, unread,
// firstError }, the check's failure, or null once a newer search started.
async function findContentFiles(parts, seq, index) {
  setContentSearchStage('Searching the chat exports...', null, null);
  const found = await contentScanWords(parts, seq);
  if (found === null) return null;
  const answer = { success: true, matched: found, unread: index.unread, firstError: index.firstError };
  if (!found.length || !parts.some(part => part.includes(' '))) return answer;
  const checked = await contentCheckParts(found, parts, seq, (done, total) => {
    setContentSearchStage(`Checking ${total.toLocaleString()} export${total === 1 ? '' : 's'} for the quoted text: ${done.toLocaleString()} of ${total.toLocaleString()}`, done, total);
  });
  if (checked === null || !checked.success) return checked;
  return { success: true, matched: checked.matched, unread: answer.unread + checked.unread, firstError: answer.firstError || checked.firstError };
}

// Each chat of the view once: { chat, folder, byTitle, matchFiles, files, exported }, title matches first, then the
// newest. matchFiles are the chat's export files holding every part. matched: the names of every such file, or null
// before the exports are searched.
function contentSearchRows(parts, matched) {
  const rows = [];
  const seen = new Set();
  contentSearchFolders().forEach(folder => (folder.chats || []).forEach(chat => {
    if (seen.has(chat.id)) return;
    const files = contentIndexFiles.get(exportIdPrefix(chat.id).toLowerCase()) || [];
    const matchFiles = matched ? files.filter(name => matched.has(name)) : [];
    const byTitle = cfSearchTextHas(chat.title || '', parts);
    if (!byTitle && !matchFiles.length) return;
    seen.add(chat.id);
    const exported = files.length > 0 || contentExportedPrefixes.has(exportIdPrefix(chat.id).toLowerCase());
    rows.push({ chat, folder, byTitle, matchFiles, files, exported });
  }));
  return rows.sort((a, b) => (b.byTitle - a.byTitle) || (new Date(b.chat.date || 0) - new Date(a.chat.date || 0)));
}

// The open folder while a folder is shown, else the folders of the account view
function contentSearchFolders() {
  return contentSearchInFolder && currentFolder ? [currentFolder] : viewFolders;
}

// A folder opened or closed changes what the search bar searches. The account dropdown and the import button
// apply to the home, and are hidden while a folder is open.
function setSearchScope(inFolder) {
  contentSearchInFolder = !!inFolder;
  document.getElementById('searchArea').classList.toggle('in-folder', contentSearchInFolder);
  document.getElementById('searchInput').placeholder = contentSearchInFolder ? "Search this folder's chats..." : 'Search folders and chats...';
  refreshContentSearchRows();
}

// The account dropdown changes viewFolders. The last search's rows are built again from the export files it found,
// which hold the exports of every account, and the list shows the matches of the accounts now chosen.
function refreshContentSearchRows() {
  const state = contentSearchState;
  if (!state) return;
  state.rows = contentSearchRows(state.parts, state.matched);
  state.shown = CONTENT_SEARCH_PAGE;
  renderContentSearch();
  fillContentSnippets(contentSearchSeq);
}

// The rows of the last search that the mode lists: by title, by exported text or either
function contentSearchShownRows(state) {
  if (contentSearchMode === 'title') return state.rows.filter(r => r.byTitle);
  if (contentSearchMode === 'content') return state.rows.filter(r => r.matchFiles.length);
  return state.rows;
}

function renderContentSearch() {
  const state = contentSearchState;
  const list = document.getElementById('contentSearchList');
  const more = document.getElementById('contentSearchMore');
  const rows = sortContentRows(contentSearchShownRows(state));
  contentMatchChatIds = new Set(rows.map(r => r.chat.id));
  renderContentSearchStatus();
  list.innerHTML = rows.slice(0, state.shown).map(contentSearchRowHtml).join('');
  const left = rows.length - state.shown;
  more.hidden = left <= 0;
  more.textContent = `Show ${Math.min(CONTENT_SEARCH_PAGE, left).toLocaleString()} more`;
  renderFolderList();
}

// { success, content } or { success: false, error } (cfHostReadExport)
async function contentReadExport(filename) {
  return cfHostReadExport(filename);
}

// Snippets of the listed rows, one export read at a time. A newer search stops the reading. An export that was not
// read gets a plain line, and its reason goes to the console.
async function fillContentSnippets(seq) {
  const cells = Array.from(document.querySelectorAll('#contentSearchList .content-search-snippet[data-file]:not([data-read])'));
  for (const cell of cells) {
    if (seq !== contentSearchSeq) return;
    const res = await contentReadExport(cell.dataset.file);
    if (seq !== contentSearchSeq) return;
    cell.dataset.read = '1';
    if (res.success) {
      cell.innerHTML = contentSnippetHtml(res.content, contentSearchState.parts);
    } else {
      console.log('[SEARCH] The export was not read:', cell.dataset.file, res.error);
      cell.textContent = 'This export couldn\'t be read right now.';
    }
  }
}

// The chats with an export, listed before the search index (organizer/chat-rows.js loadExportedPrefixes, kept until a
// sync or an import). Rows drawn before the list are drawn again with View export.
function loadContentExports() {
  loadExportedPrefixes().then(prefixes => {
    if (prefixes === contentExportedPrefixes) return;
    contentExportedPrefixes = prefixes;
    refreshContentSearchRows();
  });
}

// Asked once per page. Rows drawn before the answer are drawn again with Show in folder.
function askContentHelper() {
  if (contentHelperAsked) return;
  contentHelperAsked = true;
  cfHostHelperReady().then(ready => {
    contentHelperReady = ready;
    if (ready && contentSearchState) {
      renderContentSearch();
      fillContentSnippets(contentSearchSeq);
    }
  });
}
