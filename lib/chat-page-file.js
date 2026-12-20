// lib/chat-page-file.js
// The chat page saved beside each export: chats/<name>.html opens the chat in a browser straight from the folder.
// The page carries the export's markdown gzip-compressed and base64-encoded, and the library's chat-page.js shows it.
// Globals: CF_CHAT_PAGE_EXT, CF_CHAT_PAGE_ENCODING, CF_CHAT_PAGE_SCRIPT, CF_CHAT_PAGE_DATA_ID, cfChatPageName,
//          cfChatPageMeta, cfGzipBase64, cfChatPageEscape, cfChatPageHtml
// Depends on: nothing
// Notes: docs/notes/lib/chat-page-file.js.md

const CF_CHAT_PAGE_EXT = '.html';
const CF_CHAT_PAGE_ENCODING = 'gzip-base64';
// The page is in chats/, and the library's files are one folder up
const CF_CHAT_PAGE_SCRIPT = '../chat-page.js';
const CF_CHAT_PAGE_DATA_ID = 'cf-chat-page';

// chats/<name>.md has its page at chats/<name>.html
function cfChatPageName(exportName) {
  return exportName.replace(/\.md$/i, '') + CF_CHAT_PAGE_EXT;
}

// The chat id and title from the export's header: "# <title>", then "**Chat ID:**" or, for Cowork, "**Session ID:**"
function cfChatPageMeta(exportName, markdown) {
  const head = markdown.slice(0, 4000);
  const title = (head.match(/^# (.+)$/m) || [])[1] || exportName.replace(/\.md$/i, '');
  const chatId = (head.match(/^\*\*(?:Chat|Session) ID:\*\* *(\S+)/m) || [])[1] || '';
  return { chatId, title: title.trim(), exportName };
}

async function cfGzipBase64(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  // Chunks of 32 KB keep fromCharCode under the call stack's argument limit
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function cfChatPageEscape(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// The whole page for chats/<exportName>. files lists the export's files folder as { path, size }, with paths relative
// to <name>_files/ and joined by "/". Before chat-page.js runs, and in a browser that cannot load it, the page shows
// the chat's title and a link to its markdown file.
async function cfChatPageHtml(exportName, markdown, files) {
  const meta = cfChatPageMeta(exportName, markdown);
  const list = (files || []).map(f => ({ path: String(f.path), size: Number(f.size) || 0 }));
  const data = JSON.stringify({ ...meta, encoding: CF_CHAT_PAGE_ENCODING, files: list, markdown: await cfGzipBase64(markdown) })
    .replace(/</g, '\\u003c');
  const title = cfChatPageEscape(meta.title);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<script id="${CF_CHAT_PAGE_DATA_ID}" type="application/json">${data}</script>
<script src="${CF_CHAT_PAGE_SCRIPT}"></script>
</head>
<body>
<h1>${title}</h1>
<p><a href="${encodeURIComponent(exportName)}">${cfChatPageEscape(exportName)}</a></p>
</body>
</html>
`;
}
