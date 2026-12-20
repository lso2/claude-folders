// content/cf-import-files.js
// Builds the attachments of a full import from an export's files folder: its pictures first, then its other files, as
// many as one message carries, with any files past that packed into one zip.
// Globals: CF_IMPORT_ATTACH_MAX, CF_IMPORT_PART_MAX_BYTES, CF_IMPORT_TYPES, CF_IMPORT_TEXT_EXT, cfImportAttachName, cfImportPartRank,
//          cfReadImportPart, cfImportFiles, cfImportFilesSentence
// Depends on: lib/file-names.js (cfFilesFolderOf), lib/zip-store.js (cfZipStore), background.js (listExportParts, readExportPart)
// Notes: docs/notes/content/cf-import-files.js.md

// A chat message carries 20 files (support.claude.com article 8241126), and the transcript is one of them
const CF_IMPORT_ATTACH_MAX = 19;
// A larger file is not read through the extension's messages
const CF_IMPORT_PART_MAX_BYTES = 40 * 1024 * 1024;
const CF_IMPORT_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', json: 'application/json',
  html: 'text/html', htm: 'text/html', js: 'text/javascript', css: 'text/css', xml: 'text/xml', zip: 'application/zip'
};
// Code and settings files are sent as plain text
const CF_IMPORT_TEXT_EXT = /^(sh|bash|py|php|rb|ts|tsx|jsx|sql|ya?ml|ini|cfg|conf|toml|log|ps1|bat|mmd|tex|r|go|rs|java|c|cpp|h|cs|kt|swift)$/;

// uploads/screen.png is attached as uploads-screen.png, the naming the request explains (cfImportFilesSentence)
function cfImportAttachName(path) {
  return path.split('/').join('-');
}

// The person's pictures first, then the pictures Claude made, its artifacts, the other files, the pictures of tool
// results, and the attachments' text last: the transcript holds that text too
function cfImportPartRank(path) {
  const picture = /\.(png|jpe?g|gif|webp)$/i.test(path);
  if (picture && path.startsWith('uploads/')) return 0;
  if (picture && path.startsWith('outputs/')) return 1;
  if (path.startsWith('artifacts/')) return 2;
  if (path.startsWith('images/')) return 4;
  if (path.startsWith('attachments/')) return 5;
  return 3;
}

// { bytes } or { error }
async function cfReadImportPart(folder, path) {
  let res = null;
  try {
    res = await chrome.runtime.sendMessage({ action: 'readExportPart', folder, path, maxBytes: CF_IMPORT_PART_MAX_BYTES });
  } catch (e) {
    return { error: e.message };
  }
  if (!res || !res.success) return { error: (res && (res.code === 'too-large' ? `${res.size} bytes, over the limit` : res.error)) || 'no answer' };
  const binary = atob(res.base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { bytes };
}

// { files: [File], zipped, zipName, unread }: the export's saved files as attachments, those past CF_IMPORT_ATTACH_MAX
// in one zip named after the files folder. unread counts the files not read, each named in the console. A folder list
// that is not read throws, and the import of that chat stops there.
async function cfImportFiles(exportFilename) {
  const folder = cfFilesFolderOf(exportFilename);
  const out = { files: [], zipped: 0, zipName: '', unread: 0 };
  const listed = await chrome.runtime.sendMessage({ action: 'listExportParts', folder });
  if (!listed || !listed.success) throw new Error(`the files of ${exportFilename} were not listed: ${(listed && listed.error) || 'no answer'}`);
  const paths = Object.keys(listed.files || {})
    .sort((a, b) => cfImportPartRank(a) - cfImportPartRank(b) || a.localeCompare(b, 'en', { numeric: true }));
  const direct = paths.slice(0, paths.length > CF_IMPORT_ATTACH_MAX ? CF_IMPORT_ATTACH_MAX - 1 : CF_IMPORT_ATTACH_MAX);
  const read = async (path) => {
    const part = await cfReadImportPart(folder, path);
    if (part.error) {
      out.unread += 1;
      console.log('[IMPORT]', `${folder}/${path}`, 'not attached:', part.error);
    }
    return part.bytes || null;
  };
  for (const path of direct) {
    const bytes = await read(path);
    if (!bytes) continue;
    const name = cfImportAttachName(path);
    const ext = ((/\.([^.]+)$/.exec(name) || [])[1] || '').toLowerCase();
    const type = CF_IMPORT_TYPES[ext] || (CF_IMPORT_TEXT_EXT.test(ext) ? 'text/plain' : 'application/octet-stream');
    out.files.push(new File([bytes], name, { type }));
  }
  const entries = [];
  for (const path of paths.slice(direct.length)) {
    const bytes = await read(path);
    if (bytes) entries.push({ name: path, bytes });
  }
  if (entries.length) {
    out.zipName = `${folder}.zip`;
    out.zipped = entries.length;
    out.files.push(new File([cfZipStore(entries)], out.zipName, { type: 'application/zip' }));
  }
  console.log('[IMPORT]', exportFilename + ':', out.files.length, 'attachments,', out.zipped, 'files in the zip,', out.unread, 'not read');
  return out;
}

// The request's sentence about the attached files, or '' when none is attached
function cfImportFilesSentence(parts, exportFilename) {
  if (!parts || !parts.files.length) return '';
  const folder = cfFilesFolderOf(exportFilename);
  let text = `The chat's saved files are attached too. Each one is named after its path in the transcript's ${folder} folder, ` +
    `with its slashes turned into hyphens: ${folder}/uploads/image.png is attached as uploads-image.png.`;
  if (parts.zipped) text += ` ${parts.zipped} more files are in ${parts.zipName}, in their folders.`;
  return text + ' ';
}
