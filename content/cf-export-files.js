// content/cf-export-files.js
// Saves an export's files through the background writer, and points the export's markdown at them.
// Globals: CF_PART_SENDER, cfSaveExportFiles
// Depends on: lib/file-save.js, lib/file-refs.js (cfResolveFileRefs), lib/chat-markdown.js (EXPORT_FORMAT),
//             background.js (listExportParts, saveExportPart)
// Notes: docs/notes/content/cf-export-files.js.md

// The writer of the files folder, in the offscreen document (lib/folder-ops.js). It downloads a file itself.
const CF_PART_SENDER = {
  list: folder => chrome.runtime.sendMessage({ action: 'listExportParts', folder }),
  write: (folder, path, data) => chrome.runtime.sendMessage({ action: 'saveExportPart', folder, path, ...data })
};

// { markdown, format, files }: once the export's files are saved (lib/file-save.js), the markdown's file references
// point at them and its header names them. A file not saved, or a file list not read, gives the format before
// EXPORT_FORMAT, and the next sync exports the chat again. onFile(done, total) runs before each file.
async function cfSaveExportFiles(filename, markdown, items, onFile) {
  const files = await cfSaveFileItems(filename, items || [], CF_PART_SENDER, onFile);
  if (files.total || files.unlisted) {
    console.log('[EXPORT FILES]', filename + ':', files.stored, 'of', files.total, 'files in', files.folder + ',', files.elsewhere,
      'kept on claude.ai,', files.gone, 'removed from claude.ai,', files.failed.length, 'not saved', files.unlisted ? ', the file list not read' : '');
  }
  const linked = cfResolveFileRefs(markdown, files.folder, files.saved);
  const complete = !files.failed.length && !files.unlisted;
  return { markdown: cfWithFilesLine(linked, cfFilesLine(files)), format: complete ? EXPORT_FORMAT : EXPORT_FORMAT - 1, files };
}

