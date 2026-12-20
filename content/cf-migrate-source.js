// content/cf-migrate-source.js
// Builds the attachment, request and target folder of each chat imported from another account.
// Globals: cfMigrationStyle, cfMigrationPrompt, cfMigrateImportSource
// Depends on: lib/storage-keys.js (MIGRATION_REQUEST_KEY), content/cf-cowork-import.js (cfReadExportFile),
//             content/cf-import-files.js (cfImportFiles, cfImportFilesSentence)
// Notes: docs/notes/content/cf-migrate-source.js.md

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

// parts: the attached files of a full import (content/cf-import-files.js), or null
function cfMigrationPrompt(item, parts) {
  const intro = `Attached is the exported transcript of "${item.title}" from my other Claude account. `;
  if (item.style === 'short') return intro + 'Read it as the history of this chat and reply only with: Imported.';
  return intro + cfImportFilesSentence(parts, item.filename) + 'Reconstruct it here as our working context. Summarize what was asked and what was concluded, ' +
    'list the key facts, decisions and open questions, and keep any code, documents or drafts from it intact. ' +
    'Then treat that conversation as ours and continue from where it ended.';
}

// The export file is attached as it is on disk, with the chat's saved files when the full request is chosen, and the
// new chat is filed in the folder planned for it (content/cf-migrate.js cfMigrationFolderId)
async function cfMigrateImportSource(item) {
  const parts = item.style === 'short' ? null : await cfImportFiles(item.filename);
  return {
    sourceId: item.sourceId,
    surface: 'chat',
    filename: item.filename,
    attachMarkdown: await cfReadExportFile(item.filename),
    attachFiles: parts ? parts.files : [],
    filesUnread: parts ? parts.unread : 0,
    prompt: cfMigrationPrompt(item, parts),
    importedFrom: { chatId: item.sourceId, accountKey: item.accountKey, filename: item.filename },
    folderId: item.folderId,
    folderName: item.folderName,
    category: item.category
  };
}
