// lib/file-refs.js
// Links an export's markdown to the files saved beside it. The markdown is written with cf-file: references, and each
// is replaced by the saved file's path, or by a note naming why the file is not in the folder, once the files are saved.
// Loaded by the claude.ai content scripts and the offscreen writer, before lib/chat-blocks.js and lib/chat-files.js.
// Globals: CF_REF_SCHEME, CF_REF_STATE_TEXT, CF_IMAGE_NAME, cfHash32, cfDataKey, cfUploadKey, cfComputerKey, cfSentKey,
//          cfArtifactKey, cfUrlKey, cfRefLabel, cfRefLink, cfWebLink, cfResolveFileRefs
// Notes: docs/notes/lib/file-refs.js.md

const CF_REF_SCHEME = 'cf-file:';
// The note written in place of a file that is not in the files folder (lib/chat-files.js cfSaveFileItems states)
const CF_REF_STATE_TEXT = {
  elsewhere: 'kept on claude.ai',
  gone: 'removed from claude.ai',
  failed: 'saved by the next export',
  missing: 'not found on claude.ai'
};
const CF_IMAGE_NAME = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;

// FNV-1a over the text's code units, as 8 hex digits
function cfHash32(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

// Base64 data in a block, by its content: one image shown twice in a chat has one key, and one file
function cfDataKey(base64) {
  const data = String(base64 || '');
  return `data:${cfHash32(data)}:${data.length}`;
}

function cfUploadKey(fileUuid) {
  return `upload:${fileUuid}`;
}

// A path on Claude's computer, as the chat names it
function cfComputerKey(path) {
  return `computer:${path}`;
}

// A file Claude sent in a Cowork session, by its name
function cfSentKey(path) {
  return `sent:${String(path || '').split('/').pop()}`;
}

function cfArtifactKey(id) {
  return `artifact:${id}`;
}

// A file on claude.ai named by its address
function cfUrlKey(url) {
  return `url:${url}`;
}

// A link label with no brackets, stars or line breaks
function cfRefLabel(text, fallback) {
  return String(text || '').replace(/[\[\]*\r\n]+/g, ' ').replace(/\s+/g, ' ').trim() || fallback;
}

// image: written as ![label](...), which the offline view shows as the picture
function cfRefLink(label, key, image) {
  return `${image ? '!' : ''}[${cfRefLabel(label, image ? 'Image' : 'File')}](${CF_REF_SCHEME}${encodeURIComponent(key)})`;
}

// A link to an address on the web, kept as it is: the offline view shows it as a link
function cfWebLink(label, url, image) {
  const dest = String(url).replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20');
  return `${image ? '!' : ''}[${cfRefLabel(label, image ? 'Image' : url)}](${dest})`;
}

// saved: Map key -> { path } for a file in the folder, or { state } for one that is not. A saved file becomes a link
// to <folder>/<path>, each part percent-encoded, relative to the export in chats/.
function cfResolveFileRefs(markdown, folder, saved) {
  const pattern = /(!?)\[([^\]\n]*)\]\(cf-file:([^)\s]+)\)/g;
  return String(markdown).replace(pattern, (whole, bang, label, encoded) => {
    let key;
    try {
      key = decodeURIComponent(encoded);
    } catch (e) {
      return whole;
    }
    const entry = saved && saved.get(key);
    if (entry && entry.path) {
      // Parentheses are encoded too, so a name with one of them cannot end the link early
      const target = [folder].concat(entry.path.split('/')).map(part => encodeURIComponent(part).replace(/\(/g, '%28').replace(/\)/g, '%29')).join('/');
      return `${bang}[${label}](${target})`;
    }
    const state = CF_REF_STATE_TEXT[(entry && entry.state) || 'missing'];
    return `*[${bang ? 'Image' : 'File'}: ${label}, ${state}]*`;
  });
}
