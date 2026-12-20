// lib/file-names.js
// The names of the files saved beside an export: the chats/<export name>_files folder and safe paths inside it.
// Loaded by the claude.ai content scripts and the offscreen writer before lib/chat-files.js, and by the offline library.
// Globals: CF_FILES_SUFFIX, CF_SWAP_FILE_NAME, CF_COMPUTER_ROOT, CF_TEXT_NAME, CF_ARTIFACT_TYPE_EXT, CF_LANGUAGE_EXT,
//          CF_MIME_EXT, cfFilesFolderOf, cfSafeFileName, cfComputerPath, cfUniquePaths, cfArtifactFileName
// Notes: docs/notes/lib/file-names.js.md

const CF_FILES_SUFFIX = '_files';
// A .crswap file is Chrome's unfinished write of a folder file, and listings of a files folder skip it
const CF_SWAP_FILE_NAME = /\.crswap$/i;
// Claude's computer keeps a chat's uploads and outputs under this folder
const CF_COMPUTER_ROOT = '/mnt/user-data/';
// A name an attachment's extracted text can keep as its own: plain text, data and code files
const CF_TEXT_NAME = /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|html?|css|js|jsx|ts|tsx|py|rb|php|java|c|cc|cpp|h|hpp|cs|go|rs|swift|kt|sql|sh|bash|ps1|bat|ya?ml|toml|ini|cfg|conf|log|srt|vtt|rtf|tex|r)$/i;
const CF_ARTIFACT_TYPE_EXT = {
  'text/markdown': 'md', 'text/html': 'html', 'image/svg+xml': 'svg', 'application/vnd.ant.react': 'jsx',
  'application/vnd.ant.mermaid': 'mmd', 'text/plain': 'txt', 'text/css': 'css', 'application/json': 'json'
};
const CF_LANGUAGE_EXT = {
  javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts', jsx: 'jsx', tsx: 'tsx', python: 'py', py: 'py', html: 'html',
  css: 'css', scss: 'scss', json: 'json', bash: 'sh', shell: 'sh', sh: 'sh', zsh: 'sh', powershell: 'ps1', batch: 'bat',
  sql: 'sql', mysql: 'sql', java: 'java', c: 'c', cpp: 'cpp', 'c++': 'cpp', csharp: 'cs', 'c#': 'cs', go: 'go',
  rust: 'rs', ruby: 'rb', php: 'php', swift: 'swift', kotlin: 'kt', dart: 'dart', yaml: 'yml', yml: 'yml', xml: 'xml',
  markdown: 'md', md: 'md', r: 'r', lua: 'lua', perl: 'pl', scala: 'scala', vue: 'vue', svelte: 'svelte', toml: 'toml',
  ini: 'ini', dockerfile: 'dockerfile', graphql: 'graphql', latex: 'tex', csv: 'csv', text: 'txt', plaintext: 'txt'
};
const CF_MIME_EXT = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg',
  'application/pdf': 'pdf'
};

// chats/<export name without .md>_files
function cfFilesFolderOf(exportFilename) {
  return String(exportFilename || 'export').replace(/\.md$/i, '') + CF_FILES_SUFFIX;
}

// A file name Windows and the browser's folder access accept: no path or reserved characters, no trailing dot or
// space, no device name, and at most 120 characters with its extension kept
function cfSafeFileName(name, fallback) {
  let safe = String(name || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '');
  if (!safe || safe === '.' || safe === '..') safe = fallback;
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(safe)) safe = '_' + safe;
  if (safe.length > 120) {
    const ext = /\.[A-Za-z0-9]{1,8}$/.exec(safe);
    safe = safe.slice(0, 120 - (ext ? ext[0].length : 0)) + (ext ? ext[0] : '');
  }
  return safe;
}

// A path on Claude's computer as a path in the files folder: uploads/<name> or outputs/<path>, else files/<name>
function cfComputerPath(path) {
  const text = String(path || '');
  const parts = (text.startsWith(CF_COMPUTER_ROOT) ? text.slice(CF_COMPUTER_ROOT.length) : 'files/' + text.split('/').pop())
    .split('/').filter(Boolean);
  return parts.map((part, i) => cfSafeFileName(part, i === parts.length - 1 ? 'file' : 'folder')).join('/');
}

// Two items with one path get -2, -3 before the extension of the later ones
function cfUniquePaths(items) {
  const used = new Set();
  return items.map(item => {
    let path = item.path;
    for (let n = 2; used.has(path.toLowerCase()); n++) path = item.path.replace(/(\.[^./]+)?$/, `-${n}$1`);
    used.add(path.toLowerCase());
    return { ...item, path };
  });
}

// The artifact's title with the extension of its type or language. A title that already ends in it keeps it.
function cfArtifactFileName(artifact) {
  const ext = CF_ARTIFACT_TYPE_EXT[artifact.type] || CF_LANGUAGE_EXT[artifact.language.toLowerCase()] || 'txt';
  const base = cfSafeFileName(artifact.title, cfSafeFileName(artifact.id, 'artifact'));
  return base.toLowerCase().endsWith('.' + ext) ? base : `${base}.${ext}`;
}
