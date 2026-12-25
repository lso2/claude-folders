// content/cf-import-draft.js
// Tells an earlier import's unsent message in Claude's message box from the person's own draft, and clears it.
// Globals: CF_IMPORT_DRAFT_KEY, CF_IMPORT_DRAFT_WAIT_MS, CF_IMPORT_DRAFT_FILE, cfRememberImportDraft, cfDraftFiles,
//          cfImportDraftKind, cfClearImportDraft
// Depends on: content/cf-composer.js (CF_COMPOSER, cfSleep, cfWaitFor), content/cf-text.js (cfStripGlyphs)
// Notes: docs/notes/content/cf-import-draft.js.md

// The start of the last request typed by an import. claude.ai restores an unsent message on the next /new.
const CF_IMPORT_DRAFT_KEY = 'cfImportDraft';
// The page restores a draft and its attachments after its message box is on view
const CF_IMPORT_DRAFT_WAIT_MS = 1500;
const CF_IMPORT_DRAFT_FILE = /(cse_[A-Za-z0-9]+|\b[0-9a-f]{8})_.*\.md\b/i;

function cfRememberImportDraft(text) {
  return chrome.storage.local.set({ [CF_IMPORT_DRAFT_KEY]: cfStripGlyphs(text).slice(0, 40) });
}

// The Remove button of each attachment in the message box
function cfDraftFiles(scope) {
  return Array.from(scope.querySelectorAll(CF_COMPOSER.thumbnail)).map(thumb => {
    let el = thumb;
    while (el && el !== scope) {
      const remove = el.querySelector('button[aria-label^="Remove "]');
      if (remove) return remove;
      el = el.parentElement;
    }
    return null;
  }).filter(Boolean);
}

// 'none', 'import' for a message left by an import, or 'other' for the person's own
async function cfImportDraftKind(parts) {
  await cfSleep(CF_IMPORT_DRAFT_WAIT_MS);
  const text = cfStripGlyphs(parts.input.innerText);
  const files = parts.scope.querySelectorAll(CF_COMPOSER.thumbnail).length;
  if (!text && !files) return 'none';
  const start = (await chrome.storage.local.get(CF_IMPORT_DRAFT_KEY))[CF_IMPORT_DRAFT_KEY];
  if (text) return (start && text.startsWith(start)) || text.startsWith('Attached is the exported transcript of') ? 'import' : 'other';
  return cfDraftFiles(parts.scope).some(btn => CF_IMPORT_DRAFT_FILE.test(btn.getAttribute('aria-label'))) ? 'import' : 'other';
}

// True once the message box has no text and no attachment
async function cfClearImportDraft(parts) {
  parts.input.focus();
  if (cfStripGlyphs(parts.input.innerText)) {
    document.execCommand('selectAll', false, null);
    document.execCommand('delete', false, null);
  }
  return !!await cfWaitFor(() => {
    const [remove] = cfDraftFiles(parts.scope);
    if (remove) remove.click();
    return !parts.scope.querySelector(CF_COMPOSER.thumbnail) && !cfStripGlyphs(parts.input.innerText);
  }, 10000, 250);
}
