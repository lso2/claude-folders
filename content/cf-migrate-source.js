// content/cf-migrate-source.js
// Builds the attachments, request and target folder of each chat imported from another account.
// Globals: CF_IMPORT_REQUESTS, cfMigrationStyle, cfImportRequestText, cfMigrateImportSource
// Depends on: lib/storage-keys.js (MIGRATION_REQUEST_KEY), content/cf-cowork-import.js (cfReadOwnExport),
//             content/cf-import-files.js (cfImportFiles, cfImportFilesSentence)
// Notes: docs/notes/content/cf-migrate-source.js.md

// The text the import dialog opens with for each request, for chats and Cowork sessions. {title} is the chat's title,
// and {files} is the sentence about its attached files.
const CF_IMPORT_REQUESTS = {
  short: 'Attached is the exported transcript of "{title}". {files} Read it as the history of this chat and reply only with: Imported.',
  full: 'Attached is the exported transcript of "{title}". Read it and reconstruct the session here as our working context. ' +
    'Summarize what was asked and what was concluded, list the key facts, decisions and open questions, ' +
    'and keep any code, documents or drafts from it intact. {files}'
};

// 'short' or 'full' as chosen on the settings page. Nothing stored means the short request (1.6.0).
// Before 1.6.0 nothing stored meant full reconstruction.
async function cfMigrationStyle() {
  try {
    const stored = await chrome.storage.local.get(MIGRATION_REQUEST_KEY);
    return stored[MIGRATION_REQUEST_KEY] === 'full' ? 'full' : 'short';
  } catch (e) {
    console.log('[IMPORT] The request style was not read:', e.message);
    return 'short';
  }
}

// item.request is the text of the dialog's box. parts: the attached files (content/cf-import-files.js), or null.
// A chat without attached files has nothing at {files}.
function cfImportRequestText(item, parts, filename) {
  const files = cfImportFilesSentence(parts, filename);
  return item.request
    .replace(/ ?\{files\}/g, match => (files ? match.replace('{files}', () => files) : ''))
    .replace(/\{title\}/g, () => item.title)
    .trim();
}

// The export file is attached as it is on disk, with the chat's saved files when item.withFiles is true, and the
// new chat is filed in the folder planned for it (content/cf-migrate.js cfMigrationFolderId)
async function cfMigrateImportSource(item) {
  const { filename, content } = await cfReadOwnExport(item.filenames, item.sourceId);
  const parts = item.withFiles ? await cfImportFiles(filename) : null;
  return {
    sourceId: item.sourceId,
    surface: item.surface,
    filename,
    attachMarkdown: content,
    attachFiles: parts ? parts.files : [],
    filesUnread: parts ? parts.unread : 0,
    prompt: cfImportRequestText(item, parts, filename),
    importedFrom: { chatId: item.sourceId, accountKey: item.accountKey, filename },
    folderId: item.folderId,
    folderName: item.folderName,
    category: item.category
  };
}
