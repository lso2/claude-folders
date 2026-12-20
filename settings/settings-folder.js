// settings/settings-folder.js
// The settings page's Data folder section: the folder, the access the background writer has, and the buttons for that state.
// Globals: settingsFolderEls, folderButtonsFor, renderFolderSection, finishFolderChange, finishWithEveryVisit,
//          runFolderAllow, runFolderChoose, showFolderResult, onFolderAllowClick, onFolderChooseClick
// Depends on: lib/handle-storage.js (cfFolderState), lib/folder-state.js, lib/folder-access.js, lib/folder-picker.js,
//             settings/settings-format.js (settingsShowResult), settings/settings-accounts.js (renderAccountsSection),
//             settings/settings-helper.js (renderHelperSection)
// Notes: docs/notes/settings/settings-folder.js.md

const settingsFolderEls = {
  status: document.getElementById('folderStatus'),
  everyVisit: document.getElementById('folderEveryVisit'),
  declined: document.getElementById('folderDeclined'),
  setup: document.getElementById('folderSetup'),
  allow: document.getElementById('folderAllow'),
  choose: document.getElementById('folderChoose'),
  flag: document.getElementById('folderFlag'),
  result: document.getElementById('folderResult')
};

// The buttons a folder state offers, shared with Step 1 of the Help tab. Allow on every visit appears for a folder
// without access, as Allow access while Chrome's next prompt has Allow and Don't Allow only (declined, from
// lib/folder-access.js everyVisitDeclined). With no stored folder, the setup runs from the toolbar popup
// (lib/setup-tabs.js). A stored folder that was not read gets Choose folder as its main button.
function folderButtonsFor(view, declined) {
  return {
    allow: view.state === 'prompt',
    allowText: declined ? 'Allow access' : 'Allow on every visit',
    choose: view.state !== 'none',
    chooseText: view.state === 'unreadable' ? 'Choose folder' : 'Choose another folder',
    chooseClass: view.state === 'unreadable' ? 'btn' : 'btn btn-light'
  };
}

// The folder is the stored handle every extension page shares. Its access state is the background writer's,
// the offscreen document that saves the exports. Without the writer's answer this page checks the same handle, and
// cfDescribeWriter logs the missing answer.
async function renderFolderSection() {
  const els = settingsFolderEls;
  let view = cfDescribeWriter(await cfReadWriterState());
  if (view.state === 'unreachable') view = cfDescribeWriter(await cfFolderState());
  els.flag.hidden = true;
  els.everyVisit.hidden = true;
  els.declined.hidden = true;
  els.setup.hidden = true;
  if (view.state === 'none' && !cfFolderPickerAvailable()) {
    els.status.textContent = CF_PICKER_MISSING + (cfPickerFlagAvailable() ? ' ' + CF_PICKER_FLAG_HINT : '');
    els.flag.hidden = !cfPickerFlagAvailable();
    els.allow.hidden = true;
    els.choose.hidden = true;
    return view;
  }
  els.status.textContent = view.text;
  const declined = await everyVisitDeclined();
  const buttons = folderButtonsFor(view, declined);
  els.allow.hidden = !buttons.allow;
  els.allow.textContent = buttons.allowText;
  els.everyVisit.hidden = !buttons.allow || declined;
  els.declined.hidden = !buttons.allow || !declined;
  els.setup.hidden = view.state !== 'none';
  els.choose.hidden = !buttons.choose;
  els.choose.textContent = buttons.chooseText;
  els.choose.className = buttons.chooseClass;
  return view;
}

// Allowed access is announced to the claude.ai tabs and redraws the sections that read the folder
async function finishFolderChange(folderName) {
  await announceFolderAccess(folderName);
  await renderFolderSection();
  await renderAccountsSection();
  await renderHelperSection(true);
}

// Access from Chrome's prompt with Allow and Don't Allow only. Chrome offers Allow on every visit once it has ended:
// the background closes every Claude Folders page, this one too, and opens the Allow on every visit page
// (lib/folder-access.js reopenForEveryVisit). An answer here means this page stayed open, and the access with it.
// The access is allowed either way. A failed reopen is logged.
async function finishWithEveryVisit(folderName, label) {
  const answer = await reopenForEveryVisit();
  console.log('[SETTINGS] Reopen answer:', JSON.stringify(answer));
  await finishFolderChange(folderName);
  return { ok: true, text: `${label}Access: allowed.` };
}

// Each returns { ok, text } for the clicked page part to show, or null for a canceled folder choice. An exception's
// name and message go to the console, and the text asks for another try.
// Chrome's prompt appears during the click. Once the folder's access has ended, it offers Allow on every visit.
// After a prompt that ended with no access, Chrome's next prompt has Allow and Don't Allow only, and the every-visit
// prompt returns once the access from its Allow has ended (measured in Chromium 153).
async function runFolderAllow() {
  try {
    const result = await grantFolderAccess();
    if (!result.granted) {
      await renderFolderSection();
      return { ok: false, text: 'Access: not allowed.' };
    }
    if (result.declinedBefore) return await finishWithEveryVisit(result.folderName, '');
    await finishFolderChange(result.folderName);
    return { ok: true, text: 'Access: allowed.' };
  } catch (e) {
    console.log('[SETTINGS] Folder access was not allowed:', e.name, e.message);
    return { ok: false, text: 'Folder access couldn\'t be allowed right now. Please try again.' };
  }
}

// A pick in a tab shows Chrome's prompt with Allow and Don't Allow after the folder dialog (measured in Chromium 153)
async function runFolderChoose() {
  try {
    const result = await chooseDataFolder();
    await recordFolderAnswer(result.permission);
    if (!result.granted) {
      await renderFolderSection();
      return { ok: false, text: `Data folder: ${result.folderName}. Access: not allowed.` };
    }
    return await finishWithEveryVisit(result.folderName, `Data folder: ${result.folderName}. `);
  } catch (e) {
    if (e.name === 'AbortError') return null;
    console.log('[SETTINGS] The data folder was not chosen:', e.name, e.message);
    return { ok: false, text: 'The folder couldn\'t be chosen right now. Please try again.' };
  }
}

function showFolderResult(outcome) {
  if (outcome) settingsShowResult(settingsFolderEls.result, outcome.text, !outcome.ok);
}

async function onFolderAllowClick() {
  showFolderResult(await runFolderAllow());
}

async function onFolderChooseClick() {
  showFolderResult(await runFolderChoose());
}
