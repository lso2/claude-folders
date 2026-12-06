// lib/search-check.js
// Reads export files of one chats folder to check them for every part of a search, one time slice per call.
// Loaded by the offscreen writer (through lib/search-build.js) and by the offline library.
// Globals: CF_SEARCH_CHECK_MS, cfCheckChatsStep
// Depends on: lib/search-words.js (cfSearchTextHas)
// Notes: docs/notes/lib/search-check.js.md

// A step stops reading files after this long. A newer search's requests are answered after the step in progress.
const CF_SEARCH_CHECK_MS = 2000;

// chats: the chats folder's handle. names: the export file names to check, in order. Returns
// { success, checked, matched, unread, firstError, ms }: the first checked names were read, and matched has those whose
// text holds every part (lib/search-words.js cfSearchTextHas).
async function cfCheckChatsStep(chats, names, parts) {
  const started = Date.now();
  const matched = [];
  let unread = 0;
  let firstError = null;
  let checked = 0;
  // At least one file is read per step, and a slow file still moves the check forward
  for (; checked < names.length; checked++) {
    if (checked > 0 && Date.now() - started >= CF_SEARCH_CHECK_MS) break;
    const name = names[checked];
    try {
      const text = await (await (await chats.getFileHandle(name)).getFile()).text();
      if (cfSearchTextHas(text, parts)) matched.push(name);
    } catch (e) {
      unread++;
      if (!firstError) firstError = `${name}: ${e.name}: ${e.message}`;
    }
  }
  if (firstError) console.log('[SEARCH]', unread, 'export files not read for the check, the first:', firstError);
  return { success: true, checked, matched, unread, firstError, ms: Date.now() - started };
}
