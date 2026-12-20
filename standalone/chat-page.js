// standalone/chat-page.js
// Starts a chat page file, chats/<name>.html written by lib/chat-page-file.js: loads the parts the page needs from the
// folder this script is in, then shows the chat stored in the page.
// Globals: CF_CHAT_PAGE_PARTS, cfChatPageRoot, cfChatPageLoadPart, cfChatPageMarkdown, cfChatPageStart
// Depends on: the files in CF_CHAT_PAGE_PARTS, copied beside this script by lib/data-file.js. The last of them,
//             chat-page-frame.js, has cfChatPageShow.
// Notes: docs/notes/standalone/chat-page.js.md

// In load order, from the data folder's root (../ from chats/). The scripts run one after another. Without data.js the
// page has no folders to list in its Chats tab.
const CF_CHAT_PAGE_PARTS = [
  'color-variants.css', 'styles.css', 'page-frame.css', 'sidebar.css', 'export-page.css', 'chat-sidebar.css', 'chat-page.css',
  'data.js', 'storage-keys.js', 'library-store.js', 'color-variants.js', 'library-color.js', 'sidebar-layout.js', 'html-escape.js',
  'view-icons.js', 'view-markdown.js', 'view-chat.js', 'view-files.js', 'view-lightbox.js', 'view-outline.js', 'export-render.js',
  'export-page.js', 'chat-related.js', 'chat-sidebar.js', 'chat-page-frame.js'
];

// The address of this script's folder as the page wrote it: '../' for chats/<name>.html
const cfChatPageRoot = (() => {
  const src = (document.currentScript && document.currentScript.getAttribute('src')) || '';
  return src.slice(0, src.lastIndexOf('/') + 1);
})();

// Adds a part to the head. Resolves true once it has loaded, false when it could not be loaded.
function cfChatPageLoadPart(name) {
  return new Promise((resolve) => {
    const css = name.endsWith('.css');
    const el = document.createElement(css ? 'link' : 'script');
    if (css) {
      el.rel = 'stylesheet';
      el.href = cfChatPageRoot + name;
    } else {
      // Scripts added with async off run in the order they were added
      el.async = false;
      el.src = cfChatPageRoot + name;
    }
    el.onload = () => resolve(true);
    el.onerror = () => {
      console.log('[CHAT PAGE] Part not loaded:', name);
      resolve(false);
    };
    document.head.appendChild(el);
  });
}

// The chat's markdown from the page's data block: base64 of the gzip of the text (lib/chat-page-file.js cfGzipBase64)
async function cfChatPageMarkdown(data) {
  if (data.encoding !== 'gzip-base64') throw new Error(`unknown encoding ${data.encoding}`);
  const binary = atob(data.markdown);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

// The page's own body, its title and a link to the markdown file, is hidden until the chat is drawn. A page whose parts
// or data cannot be read shows that body.
async function cfChatPageStart() {
  const started = performance.now();
  const hide = document.createElement('style');
  hide.textContent = 'body { visibility: hidden; }';
  document.head.appendChild(hide);
  const timer = setTimeout(() => hide.remove(), 5000);
  try {
    const loaded = await Promise.all(CF_CHAT_PAGE_PARTS.map(cfChatPageLoadPart));
    if (document.readyState === 'loading') await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
    const missing = CF_CHAT_PAGE_PARTS.filter((name, i) => !loaded[i] && name !== 'data.js');
    // The data block's id is CF_CHAT_PAGE_DATA_ID of lib/chat-page-file.js
    const block = document.getElementById('cf-chat-page');
    if (missing.length || !block || typeof cfChatPageShow !== 'function') {
      console.log('[CHAT PAGE] Chat not shown:', missing.length ? `parts missing: ${missing.join(', ')}` : 'no data block');
      return;
    }
    const data = JSON.parse(block.textContent);
    const markdown = await cfChatPageMarkdown(data);
    await cfChatPageShow(data, markdown, cfChatPageRoot);
    console.log('[CHAT PAGE] Shown in', Math.round(performance.now() - started), 'ms');
  } catch (e) {
    console.log('[CHAT PAGE] Chat not shown:', e && e.name, e && e.message);
  } finally {
    clearTimeout(timer);
    hide.remove();
  }
}

cfChatPageStart();
