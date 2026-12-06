// organizer/content-index.js
// Brings the content search index up to date through the page's host, then reads each export file's words into memory.
// Shared with the offline library.
// Globals: CONTENT_INDEX_PAGE, contentIndexWords, contentIndexSigns, contentIndexFiles, contentIndexModified, contentIndexStale,
//          contentIndexAnswer, contentIndexRun, refreshContentIndex, runContentIndex, loadContentIndexWords, markContentIndexStale
// Depends on: lib/search-store.js (cfSearchStoreAll, cfSearchStoreGet), lib/chat-markdown.js (exportPrefixOfFilename), the page's
//             host file (cfHostIndexStep): organizer/organizer-host.js, or standalone/library-host.js in the library
// Notes: docs/notes/organizer/content-index.js.md

// Files whose words are read from the index in one transaction
const CONTENT_INDEX_PAGE = 100;
// Export file name -> its words { narrow, wide } (lib/search-words.js cfSearchWords), read once the index is up to date
let contentIndexWords = null;
// Export file name -> the size, modification time and words version of the words in contentIndexWords. A file with
// other values in the index is read again.
let contentIndexSigns = new Map();
// Lowercase id prefix -> the export file names with it, newest first, for the View export and Show in folder buttons
let contentIndexFiles = new Map();
// Export file name -> the file's modification time in ms, the export date for Sort by (organizer/content-sort.js)
let contentIndexModified = new Map();
// True until the first update, and again after a sync or an import or when the page is shown again
let contentIndexStale = true;
// The answer of the last update: { success, total, unread, firstError }
let contentIndexAnswer = null;
let contentIndexRun = null;

// onProgress(stage, done, total) after each time slice: stage 'update' while the files are compared with the index,
// 'load' while the words of the files it wrote are read. Resolves to { success, total, unread, firstError } or the
// folder request's failure ({ success: false, code, error }).
function refreshContentIndex(onProgress) {
  if (!contentIndexStale && contentIndexWords) return Promise.resolve(contentIndexAnswer);
  if (!contentIndexRun) contentIndexRun = runContentIndex(onProgress).finally(() => { contentIndexRun = null; });
  return contentIndexRun;
}

async function runContentIndex(onProgress) {
  let after = null;
  let answer = null;
  let unread = 0;
  let firstError = null;
  do {
    answer = await cfHostIndexStep(after);
    if (!answer || !answer.success) return answer || { success: false, error: 'the background answered nothing' };
    console.log('[SEARCH] Index step:', answer.checked, 'of', answer.total, 'checked,', answer.indexed, 'read,', answer.removed, 'removed,', answer.ms, 'ms');
    unread += answer.unread || 0;
    if (!firstError) firstError = answer.firstError || null;
    onProgress('update', answer.checked, answer.total);
    after = answer.next;
  } while (after !== null);
  let metas = null;
  try {
    metas = await cfSearchStoreAll('meta');
    await loadContentIndexWords(metas, onProgress);
  } catch (e) {
    console.log('[SEARCH] The index was not read:', e.name, e.message);
    return { success: false, code: 'index', error: `The search index was not read: ${e.name}: ${e.message}` };
  }
  contentIndexModified = new Map(metas.map(m => [m.name, m.lastModified]));
  contentIndexFiles = new Map();
  metas.forEach(m => {
    const prefix = exportPrefixOfFilename(m.name);
    if (!prefix) return;
    if (!contentIndexFiles.has(prefix)) contentIndexFiles.set(prefix, []);
    contentIndexFiles.get(prefix).push(m.name);
  });
  // Each chat's files newest first. The rows' View export and Show in folder open the first one, and older copies from
  // earlier titles and exporters follow it.
  contentIndexFiles.forEach(names => names.sort((a, b) => (contentIndexModified.get(b) || 0) - (contentIndexModified.get(a) || 0)));
  contentIndexStale = false;
  contentIndexAnswer = { success: true, total: answer.total, unread, firstError };
  console.log('[SEARCH] Index up to date:', answer.total, 'export files,', unread, 'not read');
  return contentIndexAnswer;
}

// metas: every 'meta' record of the index. The words of the files written since they were read last are read
// CONTENT_INDEX_PAGE files at a time, and the words of the files the index dropped are dropped here too.
async function loadContentIndexWords(metas, onProgress) {
  const words = contentIndexWords || new Map();
  const signs = new Map(metas.map(m => [m.name, `${m.size}:${m.lastModified}:${m.v}`]));
  Array.from(words.keys()).forEach(name => {
    if (signs.has(name)) return;
    words.delete(name);
    contentIndexSigns.delete(name);
  });
  const names = metas.map(m => m.name).filter(name => contentIndexSigns.get(name) !== signs.get(name));
  const started = Date.now();
  for (let i = 0; i < names.length; i += CONTENT_INDEX_PAGE) {
    const page = names.slice(i, i + CONTENT_INDEX_PAGE);
    (await cfSearchStoreGet('words', page)).forEach(row => {
      if (!row) return;
      words.set(row.name, { narrow: row.narrow, wide: row.wide });
      contentIndexSigns.set(row.name, signs.get(row.name));
    });
    onProgress('load', i + page.length, names.length);
  }
  contentIndexWords = words;
  if (names.length) console.log('[SEARCH] Words read for', names.length, 'export files in', Date.now() - started, 'ms');
}

function markContentIndexStale() {
  contentIndexStale = true;
}

// Exports saved from claude.ai while this page was hidden are found by the update after the page is shown again.
// The organizer also marks the index stale after a sync or an import (organizer/organizer-host.js).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') markContentIndexStale();
});
