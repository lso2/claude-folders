// organizer/content-match.js
// Finds the export files whose text holds every part of the search box text. Shared with the offline library.
// Globals: CONTENT_SCAN_MS, contentScanWords, contentCheckParts
// Depends on: lib/search-words.js (cfSearchHasWords), organizer/content-index.js (contentIndexWords), organizer/content-search.js
//             (contentSearchSeq), the page's host file (cfHostCheckExports): organizer/organizer-host.js, or
//             standalone/library-host.js in the library
// Notes: docs/notes/organizer/content-match.js.md

// The scan of the words stops for the page to draw after this long, and a newer search ends it there
const CONTENT_SCAN_MS = 12;

// The names of the export files whose words can hold every part (lib/search-words.js cfSearchHasWords), from the words
// in memory. Resolves to null once a newer search started.
async function contentScanWords(parts, seq) {
  const found = [];
  let started = performance.now();
  for (const [name, words] of contentIndexWords) {
    if (cfSearchHasWords(words, parts)) found.push(name);
    if (performance.now() - started < CONTENT_SCAN_MS) continue;
    await new Promise(resolve => setTimeout(resolve, 0));
    if (seq !== contentSearchSeq) return null;
    started = performance.now();
  }
  return seq === contentSearchSeq ? found : null;
}

// The files among names whose text holds every part, read by the page's host one time slice at a time: a part with
// spaces matches only where its words are next to each other in the text (lib/search-check.js). onProgress(checked,
// total) after each slice. Resolves to { success, matched, unread, firstError }, the host's failure, or null once a
// newer search started.
async function contentCheckParts(names, parts, seq, onProgress) {
  const matched = [];
  let rest = names;
  let unread = 0;
  let firstError = null;
  while (rest.length) {
    const answer = await cfHostCheckExports(rest, parts);
    if (seq !== contentSearchSeq) return null;
    if (!answer || !answer.success) return answer || { success: false, error: 'the background answered nothing' };
    if (!(answer.checked > 0)) return { success: false, error: `the check answered ${answer.checked} files checked` };
    matched.push(...answer.matched);
    unread += answer.unread;
    if (!firstError) firstError = answer.firstError;
    rest = rest.slice(answer.checked);
    onProgress(names.length - rest.length, names.length);
  }
  return { success: true, matched, unread, firstError };
}
