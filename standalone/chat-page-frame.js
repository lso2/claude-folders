// standalone/chat-page-frame.js
// Draws a chat page file: the navigation bar back to the library, the sidebar with its Chats and Outline tabs, and the
// chat, whose saved files are shown from the files folder beside the page by their addresses.
// Globals: CF_CHAT_PAGE_SIDEBAR_IDS, CF_CHAT_PAGE_TOGGLE, cfChatPageFolders, cfChatPageClaudeUrl, cfChatPageHost,
//          cfChatPageFrameHtml, cfChatPageShow
// Depends on: lib/export-page.js (cfShowExportPage), lib/view-outline.js (cfOutlineBuild), lib/chat-sidebar.js
//             (cfSideMount), lib/chat-related.js (cfRelatedSections, cfRelatedDraw), lib/sidebar-layout.js,
//             lib/storage-keys.js (ORGANIZER_LAYOUT_KEY), lib/view-icons.js (cfViewIcon), lib/html-escape.js (esc),
//             data.js (claudeFoldersData), all loaded by standalone/chat-page.js
// Notes: docs/notes/standalone/chat-page-frame.js.md

const CF_CHAT_PAGE_SIDEBAR_IDS = { sidebar: 'sidebar', toggle: 'sidebarToggle', resizer: 'sidebarResizer' };
// The sidebar's collapse button, drawn as in the organizer (organizer/index.html)
const CF_CHAT_PAGE_TOGGLE = '<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor"><path d="M16.5 4C17.3284 4 18 4.67157 ' +
  '18 5.5V14.5C18 15.3284 17.3284 16 16.5 16H3.5C2.67157 16 2 15.3284 2 14.5V5.5C2 4.67157 2.67157 4 3.5 4H16.5ZM7 15H16.5C16.7761 ' +
  '15 17 14.7761 17 14.5V5.5C17 5.22386 16.7761 5 16.5 5H7V15ZM3.5 5C3.22386 5 3 5.22386 3 5.5V14.5C3 14.7761 3.22386 15 3.5 ' +
  '15H6V5H3.5Z"></path></svg>';

// The folders of data.js, or none when the page could not load it
function cfChatPageFolders() {
  const data = typeof claudeFoldersData !== 'undefined' ? claudeFoldersData : null;
  return data && Array.isArray(data.folders) ? data.folders : [];
}

// The chat's address on claude.ai: the one data.js recorded, which the organizer's View chat opens, else the export's
// URL line, else one built from the id the way lib/group-folders.js builds it (a Cowork session's id starts with cse_)
function cfChatPageClaudeUrl(chatId, markdown, folders) {
  for (const folder of folders) {
    const chat = (folder.chats || []).find(c => c.id === chatId);
    if (chat && /^https:\/\/claude\.ai\//.test(chat.url || '')) return chat.url;
  }
  const line = /^\*\*URL:\*\* *(https:\/\/claude\.ai\/\S+)/m.exec(markdown.slice(0, 4000));
  if (line) return line[1];
  if (!chatId) return '';
  return /^cse_/.test(chatId) ? `https://claude.ai/cowork/${chatId}` : `https://claude.ai/chat/${chatId}`;
}

// The view's host: a saved file's address in <name>_files beside the page, each part percent-encoded as the export
// wrote it (lib/file-refs.js cfResolveFileRefs). A page opened from disk may not read files with a script, and the
// view hands their addresses to the browser. files: the files folder's listing in the page's data block,
// [{ path, size }], for the Files section and the chips' sizes. A page written without it has no Files section.
function cfChatPageHost(exportName, files) {
  const folder = String(exportName || '').replace(/\.md$/i, '') + '_files';
  const part = name => encodeURIComponent(name).replace(/\(/g, '%28').replace(/\)/g, '%29');
  const host = { folder, fileUrl: path => [folder, ...String(path).split('/')].map(part).join('/') };
  if (Array.isArray(files)) {
    host.listFiles = async () => files.filter(f => f && typeof f.path === 'string').map(f => ({ path: f.path, size: Number(f.size) || 0 }));
  }
  return host;
}

// The organizer's frame: the sidebar, and the main column with the navigation bar above the chat's place
function cfChatPageFrameHtml(library, claudeUrl) {
  const open = claudeUrl ? `<a class="btn-secondary cf-nav-link" href="${esc(claudeUrl)}" target="_blank" rel="noopener">` +
    `${cfViewIcon('external', 15)}<span>Open on claude.ai</span></a>` : '';
  return '<div class="app-layout" id="appLayout"><aside class="sidebar" id="sidebar"><div class="sidebar-header">' +
    `<button class="sidebar-toggle" id="sidebarToggle" title="Collapse sidebar" aria-label="Collapse sidebar">${CF_CHAT_PAGE_TOGGLE}</button>` +
    '<span class="logo-text">Claude</span></div><div class="sidebar-scroll" id="sidebarScroll"></div>' +
    '<div class="sidebar-resizer" id="sidebarResizer" role="separator" aria-orientation="vertical" aria-label="Resize sidebar" tabindex="0"></div></aside>' +
    '<div class="main-column"><main class="main-content" id="mainContent"><div class="top-bar"><header class="page-header">' +
    `<a class="page-title cf-nav-brand" href="${esc(library)}">Claude Folders</a>` +
    `<nav class="header-actions" aria-label="Claude Folders"><a class="btn-secondary cf-nav-link" href="${esc(library)}" title="Open this chat in the library">` +
    `${cfViewIcon('back', 15)}<span>Library</span></a>${open}</nav></header></div>` +
    '<div id="chatView" class="content-view"></div></main></div></div>';
}

// data: the page's data block, { chatId, title, exportName }. root: the address of the library's folder, '../'.
async function cfChatPageShow(data, markdown, root) {
  const folders = cfChatPageFolders();
  const library = `${root}index.html${data.chatId ? `?chat=${encodeURIComponent(data.chatId)}` : ''}`;
  document.body.innerHTML = cfChatPageFrameHtml(library, cfChatPageClaudeUrl(data.chatId, markdown, folders));
  const view = cfShowExportPage(document.getElementById('chatView'), {
    title: data.title, markdown, host: cfChatPageHost(data.exportName, data.files), scroller: document.getElementById('mainContent'),
    file: data.exportName ? { text: data.exportName, href: encodeURIComponent(data.exportName) } : null
  });
  const side = cfSideMount(document.getElementById('sidebarScroll'));
  cfOutlineBuild(side.outline, view);
  // Every chat links to the library, which says when a chat has no export yet
  const has = () => true;
  const links = {
    chat: c => `${root}index.html?chat=${encodeURIComponent(c.id)}`,
    folder: s => `${root}index.html?folder=${encodeURIComponent(s.id)}`
  };
  cfRelatedDraw(side.chats, cfRelatedSections(data.chatId, folders, has), data.chatId, has, links, null);
  // The width and the collapsed state are the offline library's (standalone/library-store.js)
  const layout = await cfReadSidebarLayout(ORGANIZER_LAYOUT_KEY);
  cfApplySidebarLayout(layout, CF_CHAT_PAGE_SIDEBAR_IDS);
  cfSetupSidebarFrame(layout, ORGANIZER_LAYOUT_KEY, CF_CHAT_PAGE_SIDEBAR_IDS);
}
