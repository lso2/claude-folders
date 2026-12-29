// lib/clean-files.js
// Cleans the exports already in chats/ with the export cleanup's settings, one time slice per call.
// Loaded by the offscreen writer for the background's folderCleanExports and folderHaltClean (lib/clean-runs.js).
// Globals: CF_CLEAN_STEP_MS, cfCleanStepOpen, cfCleanHalted, cfHaltCleanStep, cfCleanGroups, cfWithSavedLine, cfCleanGroup, cfCleanExportsStep
// Depends on: lib/clean-export.js (cfCleanExport, cfCleanRules), lib/chat-markdown.js (exportSavedAt, exportPrefixOfFilename),
//             lib/chat-page-write.js (cfWriteExportWithPage), lib/handle-storage.js (checkFolderAccess, cfAccessRefusal, loadFolderHandle)
// Notes: docs/notes/lib/clean-files.js.md

// A step starts no new chat after this long. The background waits 5 minutes for a step's answer (lib/folder-worker.js).
const CF_CLEAN_STEP_MS = 8000;
// True while a step runs in this document. A second step asked for in that time is refused.
let cfCleanStepOpen = false;
// True after a pause or stop, until the step in progress has ended
let cfCleanHalted = false;

// The step in progress ends after its current chat
function cfHaltCleanStep() {
  cfCleanHalted = cfCleanStepOpen;
  return { success: true };
}

// The export files of chats/ grouped by their chat's id prefix, sorted by it: [{ key, entries }]. A file without a prefix
// is a group of its own.
async function cfCleanGroups(chats) {
  const groups = new Map();
  for await (const entry of chats.values()) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.md')) continue;
    const key = exportPrefixOfFilename(entry.name) || entry.name;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  return Array.from(groups, ([key, entries]) => ({ key, entries })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// The markdown with the time its export was saved in the header, under the Exported line. A header with that line keeps it.
function cfWithSavedLine(markdown, savedAt) {
  const header = markdown.split(/\r?\n---\r?\n/, 1)[0];
  if (/^\*\*Saved:\*\* /m.test(header)) return markdown;
  const line = /^\*\*Exported:\*\*[^\n]*\n/m.exec(header) || /^# [^\n]*\n\n?/.exec(header);
  const at = line ? line.index + line[0].length : 0;
  return `${markdown.slice(0, at)}**Saved:** ${savedAt}  \n${markdown.slice(at)}`;
}

// Cleans one chat's files from the oldest save to the newest. Once one is written, the newer ones are written too: the
// newest export of a chat stays the one with the newest file time. A file changed while it was being cleaned is left as it is.
async function cfCleanGroup(group, rules, tally) {
  const files = [];
  for (const entry of group.entries) {
    const file = await entry.getFile();
    files.push({ entry, file, text: await file.text(), savedAt: null });
  }
  files.forEach(f => { f.savedAt = exportSavedAt(f.text, f.file.lastModified); });
  files.sort((a, b) => a.savedAt.localeCompare(b.savedAt));
  let wrote = false;
  for (const { entry, file, text, savedAt } of files) {
    const cleaned = cfCleanExport(text, rules);
    tally.checked += 1;
    if (cleaned === text && !wrote) continue;
    if ((await entry.getFile()).lastModified !== file.lastModified) continue;
    const written = await cfWriteExportWithPage(entry.name, cfWithSavedLine(cleaned, savedAt));
    if (!written.success) throw new Error(`${entry.name}: ${written.error || written.code}`);
    wrote = true;
    if (cleaned !== text) {
      tally.cleaned += 1;
      tally.saved += text.length - cleaned.length;
    }
  }
}

// after: the last group key the step before checked, or null to start. Returns { success, total, checked, cleaned, saved,
// failed, firstError, next }: total counts every export file, saved the characters removed, and next is null at the end.
async function cfCleanExportsStep(after, settings) {
  if (cfCleanStepOpen) return { success: false, code: 'busy', error: 'Another cleanup step is running in this document' };
  if (!settings) return { success: false, error: 'The cleanup request carried no settings' };
  cfCleanStepOpen = true;
  const started = Date.now();
  try {
    const refusal = cfAccessRefusal(await checkFolderAccess());
    if (refusal) return refusal;
    let groups;
    try {
      groups = await cfCleanGroups(await (await loadFolderHandle()).getDirectoryHandle('chats', { create: false }));
    } catch (e) {
      if (e.name !== 'NotFoundError') return { success: false, code: 'read', error: `${e.name}: ${e.message}` };
      groups = [];
    }
    const rules = cfCleanRules(settings);
    const tally = { checked: 0, cleaned: 0, saved: 0, failed: 0 };
    let firstError = null;
    const first = after === null ? 0 : groups.findIndex(group => group.key > after);
    let index = first < 0 ? groups.length : first;
    // Every step cleans at least one chat, even after a slow listing
    for (let done = 0; index < groups.length && (!done || (!cfCleanHalted && Date.now() - started < CF_CLEAN_STEP_MS)); index++, done++) {
      try {
        await cfCleanGroup(groups[index], rules, tally);
      } catch (e) {
        tally.failed += 1;
        if (!firstError) firstError = `${e.name}: ${e.message}`;
      }
    }
    return { success: true, total: groups.reduce((n, group) => n + group.entries.length, 0), ...tally, firstError,
      next: index < groups.length ? groups[index - 1].key : null };
  } finally {
    cfCleanStepOpen = false;
    cfCleanHalted = false;
  }
}
