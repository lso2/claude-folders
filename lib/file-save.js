// lib/file-save.js
// Saves an export's files in its files folder, and writes the header line that names them.
// Loaded by the claude.ai content scripts and the offscreen writer, after lib/file-names.js.
// Globals: cfSaveFileItems, cfFilesLine, cfWithFilesLine
// Depends on: lib/file-names.js (cfFilesFolderOf). Run-time callers pass the writer of cfSaveFileItems.
// Notes: docs/notes/lib/file-save.js.md

// Saves the items (lib/chat-files.js, lib/cowork-files.js) in the export's files folder. writer.list(folder) answers
// { success, files: { [path]: { size, lastModified } } }, and writer.write(folder, path, data) answers { success, path,
// gone, error } for data { text }, { base64 } or { url, fixExtension }: the writer downloads a url itself. A download
// already in the folder with the listed size and written after the file's time on Claude's computer is kept.
// onFile(done, total) runs before each. Returns { folder, total, stored, elsewhere, gone, failed, unlisted, saved }:
// stored counts the files in the folder, elsewhere the files that stay on claude.ai, gone the files removed from
// claude.ai, failed lists the paths of the others, unlisted is true when a chat's file list could not be read, and saved
// maps each item key to { path } in the folder or to { state } (lib/file-refs.js cfResolveFileRefs).
async function cfSaveFileItems(exportFilename, items, writer, onFile) {
  const listed = items.filter(item => !item.unlisted);
  const result = { folder: cfFilesFolderOf(exportFilename), total: listed.length, stored: 0, elsewhere: 0, gone: 0, failed: [],
    unlisted: listed.length < items.length, saved: new Map() };
  const mark = (item, entry) => item.keys.forEach(key => result.saved.set(key, entry));
  const saving = [];
  for (const item of listed) {
    if (!item.elsewhere) saving.push(item);
    else {
      result.elsewhere += 1;
      mark(item, { state: 'elsewhere' });
    }
  }
  if (!saving.length) return result;
  const onDiskAnswer = await writer.list(result.folder);
  const onDisk = (onDiskAnswer && onDiskAnswer.success && onDiskAnswer.files) || {};
  for (let i = 0; i < saving.length; i++) {
    const item = saving[i];
    if (onFile) onFile(i + 1, saving.length);
    const have = onDisk[item.path];
    if (item.url && have && item.size !== null && have.size === item.size && (!item.at || have.lastModified >= Date.parse(item.at))) {
      result.stored += 1;
      mark(item, { path: item.path });
      continue;
    }
    const data = typeof item.text === 'string' ? { text: item.text } : item.base64 ? { base64: item.base64 } : { url: item.url, fixExtension: !!item.fixExtension };
    let written = null;
    try {
      written = await writer.write(result.folder, item.path, data);
    } catch (e) {
      written = { success: false, error: e.message };
    }
    if (written && written.success) {
      result.stored += 1;
      mark(item, { path: written.path || item.path });
    } else if (written && written.gone) {
      result.gone += 1;
      mark(item, { state: 'gone' });
      console.log('[EXPORT FILES]', item.path, 'of', exportFilename, 'was removed from claude.ai:', written.error);
    } else {
      result.failed.push(item.path);
      mark(item, { state: 'failed' });
      console.log('[EXPORT FILES]', item.path, 'of', exportFilename, 'not saved:', (written && written.error) || 'the writer answered nothing');
    }
  }
  return result;
}

// The export header's Files line: the files kept in the files folder, those that stay on claude.ai, those claude.ai no
// longer serves, and those the next export saves
function cfFilesLine(result) {
  if (!result || (!result.total && !result.unlisted)) return '**Files:** none';
  const parts = [`${result.stored} in ${result.folder}`];
  if (result.elsewhere) parts.push(`${result.elsewhere} kept on claude.ai`);
  if (result.gone) parts.push(`${result.gone} removed from claude.ai`);
  if (result.failed.length) parts.push(`${result.failed.length} saved by the next export`);
  if (result.unlisted) parts.push('the files on Claude\'s computer saved by the next export');
  return `**Files:** ${parts.join(', ')}`;
}

// The Files line goes before the header's Export format line, or after its Chat ID or Session ID line in an export with
// no Export format line
function cfWithFilesLine(markdown, line) {
  const text = String(markdown);
  if (/^\*\*Export format:\*\* /m.test(text)) return text.replace(/^(\*\*Export format:\*\* [^\n]*)$/m, (whole) => `${line}  \n${whole}`);
  return text.replace(/^(\*\*(?:Chat|Session) ID:\*\* [^\n]*)\n/m, (whole, idLine) => `${idLine}  \n${line}\n`);
}
