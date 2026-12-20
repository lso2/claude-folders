// organizer/chat-view.js
// Shows a chat in the main column in place of the folder list, a folder or the analytics, with the sidebar's Chats and
// Outline tabs. Shared with the offline library.
// Globals: chatViewState, chatViewTitle, showChatView, reloadChatView, closeChatView, drawChatSidebar
// Depends on: lib/export-page.js, lib/view-outline.js, lib/chat-sidebar.js, lib/chat-related.js, lib/chat-markdown.js
//             (exportIdPrefix), organizer/page-history.js (notePageView), organizer/analytics.js (setAnalyticsPressed),
//             organizer/folders.js (openFolder), organizer/chat-rows.js (loadExportedPrefixes, exportedPrefixesListed),
//             organizer/accounts.js (viewFolders), the page's state (currentFolder), the page's host file (cfHostLoadChat)
// Notes: docs/notes/organizer/chat-view.js.md

// The chat shown: its id (null while none is), its title, the view lib/export-page.js drew and the page's own title.
// seq counts the chats opened, and a read that finishes after another chat was opened is dropped.
const chatViewState = { chatId: null, title: '', view: null, seq: 0, pageTitle: null };

// The chat's title in the folders the page shows, or ''
function chatViewTitle(chatId) {
  for (const folder of viewFolders) {
    const chat = (folder.chats || []).find(c => c.id === chatId);
    if (chat && chat.title) return chat.title;
  }
  return '';
}

// Hides the other views and shows the chat's place with the sidebar's tabs, then reads the chat (cfHostLoadChat) and
// shows it. The address becomes ?chat=<id> (organizer/page-history.js).
async function showChatView(chatId, title) {
  const box = document.getElementById('chatView');
  const scroller = document.getElementById('mainContent');
  ['folderListView', 'folderDetailView', 'analyticsView'].forEach(id => document.getElementById(id).classList.add('hidden'));
  // The search bar is hidden here, as on the analytics page
  document.getElementById('searchArea').hidden = true;
  setAnalyticsPressed(false);
  currentFolder = null;
  cfOutlineStop();
  if (chatViewState.view) cfViewClose(chatViewState.view);
  if (chatViewState.pageTitle === null) chatViewState.pageTitle = document.title;
  Object.assign(chatViewState, { chatId, title: title || chatViewTitle(chatId), view: null });
  const seq = ++chatViewState.seq;
  box.classList.remove('hidden');
  box.classList.add('cf-view');
  box.innerHTML = '<p class="cf-opening">Opening the chat...</p>';
  document.body.classList.add('cf-chat-open');
  scroller.scrollTop = 0;
  notePageView();
  const side = cfSideMount(document.getElementById('sidebarScroll'));
  side.outline.innerHTML = '';
  drawChatSidebar(side.chats, chatId);
  const got = await cfHostLoadChat(chatId, chatViewState.title);
  if (seq !== chatViewState.seq) return;
  if (!got.markdown) {
    cfShowExportProblem(box, got.heading, got.text, got.action || null);
    return;
  }
  const view = chatViewState.view = cfShowExportPage(box, {
    title: chatViewState.title, markdown: got.markdown, host: got.host, scroller, openLink: true, file: got.file, actions: got.actions
  });
  chatViewState.title = view.title;
  document.title = `${view.title} | Claude Folders`;
  cfOutlineBuild(side.outline, view);
}

// Reads and shows the chat shown again, once the page may read it
function reloadChatView() {
  if (chatViewState.chatId) showChatView(chatViewState.chatId, chatViewState.title);
}

// Empties the chat's place before another view is shown. The search bar and the sidebar's own rows are shown again.
// Returns true when a chat was shown.
function closeChatView() {
  if (!chatViewState.chatId) return false;
  chatViewState.seq++;
  chatViewState.chatId = null;
  cfOutlineStop();
  if (chatViewState.view) cfViewClose(chatViewState.view);
  chatViewState.view = null;
  const box = document.getElementById('chatView');
  box.classList.add('hidden');
  box.innerHTML = '';
  document.body.classList.remove('cf-chat-open');
  document.getElementById('searchArea').hidden = false;
  cfSideUnmount(document.getElementById('sidebarScroll'));
  document.title = chatViewState.pageTitle;
  return true;
}

// The Chats tab: the folders and groups that hold the chat, then Recents. Clicking a row shows its chat here, and
// clicking a section's name shows its folder. A chat is dimmed when the page listed the export files and found none for
// it. A page that could not list them (the library before its folder is allowed) dims none.
async function drawChatSidebar(panel, chatId) {
  const prefixes = await loadExportedPrefixes();
  if (chatViewState.chatId !== chatId) return;
  const has = exportedPrefixesListed ? chat => prefixes.has(exportIdPrefix(chat.id).toLowerCase()) : () => true;
  const links = { chat: c => `?chat=${encodeURIComponent(c.id)}`, folder: s => `?folder=${encodeURIComponent(s.id)}` };
  const open = { chat: (id, title) => showChatView(id, title), folder: id => openFolder(id) };
  cfRelatedDraw(panel, cfRelatedSections(chatId, viewFolders, has), chatId, has, links, open);
}
