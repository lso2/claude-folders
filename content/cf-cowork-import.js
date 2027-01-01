// content/cf-cowork-import.js
// Builds the attachment and request of a Cowork session imported from another account, and waits for its task.
// Globals: cfReadExportFile, cfReadOwnExport, cfCoworkImportSource, cfWaitForCoworkTurn
// Depends on: lib/cowork-api.js (coworkTurnFinished), content/cf-composer.js (cfSleep), background.js (readExportFile),
//             lib/long-text.js (cfReadExportText), content/cf-import-files.js (cfImportFiles),
//             content/cf-migrate-source.js (cfImportRequestText)
// Notes: docs/notes/content/cf-cowork-import.js.md

async function cfReadExportFile(filename, maxBytes) {
  const res = maxBytes ? await chrome.runtime.sendMessage({ action: 'readExportFile', filename, maxBytes }) : await cfReadExportText(filename);
  if (!res) throw new Error(`${filename} could not be read: the response from the background was empty`);
  if (!res.success) throw new Error(`${filename} could not be read: ${res.error || "the folder worker's failure had no message"}`);
  return res.content;
}

// { filename, content } of the chat's export among filenames, the files with its id prefix. The id in the header decides.
async function cfReadOwnExport(filenames, chatId) {
  for (const filename of filenames) {
    const content = await cfReadExportFile(filename);
    if (exportIsOf(exportSourceId(content), chatId)) return { filename, content };
  }
  throw new Error(`${filenames.join(', ')} ${filenames.length === 1 ? 'has' : 'have'} the id of another chat`);
}

// The export file is attached as it is on disk, with the session's saved files when item.withFiles is true.
// Cowork reads attachments with its tools. A task imported with its account's folders (content/cf-migrate.js) goes to
// the folder planned for it.
async function cfCoworkImportSource(item) {
  const { filename, content } = await cfReadOwnExport(item.filenames, item.sessionId);
  const parts = item.withFiles ? await cfImportFiles(filename) : null;
  return {
    sourceId: item.sessionId,
    surface: item.surface,
    filename,
    attachMarkdown: content,
    attachFiles: parts ? parts.files : [],
    filesUnread: parts ? parts.unread : 0,
    prompt: cfImportRequestText(item, parts, filename),
    importedFrom: { coworkSessionId: item.sessionId, filename, accountKey: item.accountKey || null },
    folderId: item.folderId || 'cowork-imports',
    folderName: item.folderName || 'Imported Cowork chats',
    category: item.category || 'Imported'
  };
}

// Polled every 3 seconds. A failed read is logged and polled again.
async function cfWaitForCoworkTurn(sessionId, orgId, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (await coworkTurnFinished(sessionId, orgId)) return true;
    } catch (e) {
      console.log('[IMPORT] Could not read the events of', sessionId, '-', e.message);
    }
    await cfSleep(3000);
  }
  return false;
}
