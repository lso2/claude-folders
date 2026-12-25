// content/cf-import-dialog.js
// The dialog that starts an import from another account.
// Globals: CF_IMPORT_BATCH_DEFAULT, CF_IMPORT_BATCH_MAX, CF_IMPORT_PARALLEL_DEFAULT, CF_IMPORT_PARALLEL_MAX,
//          cfImportDialogChoices, cfImportPlanHtml, cfImportNumber, cfImportChoiceHtml, cfImportOptionsHtml, cfOpenImportDialog
// Depends on: content/cf-migrate.js, content/cf-migrate-source.js (cfMigrationStyle, CF_IMPORT_REQUESTS), content/cf-import.js
//             (cfStartImportRun), content/cf-import-groups.js, content/cf-import-controls.js, content/cf-import-deleted.js,
//             content/cf-import-list.js, content/cf-import-unsynced.js, content/cf-model-menu.js (cfModelList),
//             content/cf-composer.js (cfComposerParts, cfSurfaceGroup),
//             content/cf-account-view.js, content/cf-disk.js (cfCheckWriteAccess), content/cf-text.js,
//             lib/storage-keys.js (MIGRATION_REQUEST_KEY)
// Notes: docs/notes/content/cf-import-dialog.js.md

// The batch size the dialog opens with, and the largest one it accepts
const CF_IMPORT_BATCH_DEFAULT = 25;
const CF_IMPORT_BATCH_MAX = 500;
// The chats running at the same time
const CF_IMPORT_PARALLEL_DEFAULT = 3;
const CF_IMPORT_PARALLEL_MAX = 25;

// [{ value, label, accounts }]: All other accounts when there are 2 or more, then each other account with chats
function cfImportDialogChoices() {
  const others = cfOtherAccountsWithChats();
  const noun = (n) => `${n} chat${n === 1 ? '' : 's'}`;
  const choices = others.map(a => ({ value: a.key, label: `${cfAccountLabel(a)} (${noun(a.chatCount)})`, accounts: [a] }));
  if (others.length > 1) choices.unshift({ value: 'all', label: `All other accounts (${noun(others.reduce((n, a) => n + a.chatCount, 0))})`, accounts: others });
  return choices;
}

// checking: the imported chats are being looked up in Claude (content/cf-import-deleted.js)
// open: the chat list is open (content/cf-import-list.js)
function cfImportPlanHtml(plan, accounts, open, checking) {
  const what = [plan.chats ? `${plan.chats} chat${plan.chats === 1 ? '' : 's'}` : '', plan.tasks ? `${plan.tasks} Cowork task${plan.tasks === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ');
  const lines = [`<button type="button" class="cf-import-count" aria-expanded="${open}" aria-controls="cf-import-pane" title="${open ? 'Hide' : 'Show'} the chats">` +
    `<span>${plan.items.length ? `To import: ${what}` : 'Nothing to import'}</span>${CF_IMPORT_LIST_ARROW}</button>`];
  if (plan.deleted) lines.push(`<div>${plan.deleted} of them imported before and deleted in Claude since</div>`);
  if (checking) lines.push('<div>Checking for imported chats deleted in Claude...</div>');
  const skipped = cfMigrationSummary(plan);
  if (skipped) lines.push(`<div>${cfEscapeHtml(skipped)}</div>`);
  if (plan.skipped.noExport) {
    const who = accounts.length === 1 ? cfAccountLabel(accounts[0]) : 'each of those accounts';
    lines.push(`<div>Syncing while signed in to ${cfEscapeHtml(who)} writes the missing exports.</div>`);
  }
  return lines.join('');
}

// A whole number from 1 to the field's max. A number outside that becomes the nearest of those, and an empty field
// the number the dialog opened with.
function cfImportNumber(field) {
  const n = Math.round(Number(field.value));
  const value = field.value.trim() && Number.isFinite(n) ? Math.min(Number(field.max), Math.max(1, n)) : Number(field.defaultValue);
  field.value = String(value);
  return value;
}

// One dropdown of the model row. names: the choices read from Claude's model menu.
function cfImportChoiceHtml(cls, label, names) {
  const options = names.map(name => `<option value="${cfEscapeHtml(name)}">${cfEscapeHtml(name)}</option>`).join('');
  return `<label class="cf-import-choice"><span class="cf-import-label">${label}</span><select class="cf-import-select cf-select ${cls}"><option value="">As selected in Claude</option>${options}</select></label>`;
}

// list: { models, efforts } (content/cf-model-menu.js). The request with its text, the files, groups and import again boxes, the number of chats at the same time and the batch pause
function cfImportOptionsHtml(style, list) {
  return `
      <fieldset class="cf-import-request">
        <legend class="cf-import-label">Request sent with each chat</legend>
        <label class="cf-import-option"><input type="radio" name="cf-import-request" value="short"${style === 'short' ? ' checked' : ''}> Short: Claude replies with one line</label>
        <label class="cf-import-option"><input type="radio" name="cf-import-request" value="full"${style === 'short' ? '' : ' checked'}> Reconstruct: Claude replies with a summary of the chat</label>
        <textarea class="cf-import-text" rows="6" aria-label="Text of the request" aria-describedby="cf-import-text-note"></textarea>
        <div class="cf-import-note cf-import-text-note" id="cf-import-text-note">{title} is the chat's title. {files} is a sentence about its attached files.</div>
      </fieldset>
      ${list.models.length ? `<div class="cf-import-choices">${cfImportChoiceHtml('cf-import-model', 'Model', list.models)}${cfImportChoiceHtml('cf-import-effort', 'Effort', list.efforts)}</div>` : ''}
      <label class="cf-import-option"><input type="checkbox" class="cf-import-files-on"> Attach each chat's saved images and files</label>
      <label class="cf-import-option cf-import-groups" hidden><input type="checkbox" class="cf-import-groups-on" checked> <span></span></label>
      <label class="cf-import-option cf-import-again" hidden><input type="checkbox" class="cf-import-again-on"> <span></span></label>
      <label class="cf-import-option">Chats running at the same time
        <input type="number" class="cf-import-number cf-import-parallel" min="1" max="${CF_IMPORT_PARALLEL_MAX}" step="1" value="${CF_IMPORT_PARALLEL_DEFAULT}"></label>
      <label class="cf-import-option cf-import-batch"><input type="checkbox" class="cf-import-batch-on"> Pause after each batch of
        <input type="number" class="cf-import-number cf-import-batch-size" min="1" max="${CF_IMPORT_BATCH_MAX}" step="1" value="${CF_IMPORT_BATCH_DEFAULT}" disabled aria-label="Chats in each batch"> chats</label>
      <div class="cf-import-note">Each chat is started as a new chat in this account, with its export attached. The progress bar has Pause, Resume and Stop.</div>`;
}

// preselectKey: the account the dialog opens on (the one the panel or the organizer shows), or null for the first
async function cfOpenImportDialog(preselectKey) {
  if (document.querySelector('.cf-import-overlay')) return;
  // This tab is running an import: its bar is shown again
  if (cfImportLive) {
    cfRevealImportBar();
    return;
  }
  const access = await cfCheckWriteAccess();
  if (!access.ok) {
    if (cfIsFolderRefusal(access)) cfPromptFolderAccess(access);
    else {
      console.log('[IMPORT] The import dialog did not open:', access.error);
      showNotification('The import couldn\'t open right now. Please try again in a moment.', true);
    }
    return;
  }
  // Read again at each opening: another login can have exported or synced since
  await cfLoadAccountList();
  const choices = cfImportDialogChoices();
  const selected = choices.find(c => c.value === preselectKey) || choices.find(c => c.value !== 'all') || null;
  const style = await cfMigrationStyle();
  const list = choices.length ? await cfModelList() : null;
  // The model menu was read in the meantime, and a second click could have opened the dialog
  if (document.querySelector('.cf-import-overlay')) return;
  // Without a message box on this page, the switch is offered
  const split = !cfComposerParts() || !!cfSurfaceGroup();
  const options = choices.map(c => `<option value="${cfEscapeHtml(c.value)}"${c === selected ? ' selected' : ''}>${cfEscapeHtml(c.label)}</option>`).join('');
  const overlay = document.createElement('div');
  overlay.className = 'cf-confirm-overlay cf-import-overlay';
  overlay.innerHTML = `
    <div class="cf-confirm-box cf-import-box" role="dialog" aria-modal="true" aria-labelledby="cf-import-title">
      <div class="cf-import-main">
      <div class="cf-confirm-title" id="cf-import-title">Import chats from another account</div>
      ${choices.length ? `
      <label class="cf-import-label" for="cf-import-from">From</label>
      <select id="cf-import-from" class="cf-import-select cf-select">${options}</select>
      <div class="cf-import-into">Into ${cfEscapeHtml(cfAccountLabel(cfOwnAccount()))} (signed in here)</div>
      <div class="cf-import-plan" aria-live="polite">Reading the data folder...</div>
      ${cfImportOptionsHtml(style, list)}` : `
      <div class="cf-import-plan">No other account has chats in the data folder. Syncing while signed in to another account writes its chats there.</div>`}
      <div class="cf-confirm-actions">
        <button class="cf-confirm-cancel">${choices.length ? 'Cancel' : 'Close'}</button>
        ${choices.length ? '<button class="cf-confirm-ok cf-import-start" disabled>Import</button>' : ''}
      </div>
      </div>
      ${choices.length ? cfImportListHtml() : ''}
    </div>
  `;
  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  // The dialog takes Escape. Claude's page and the folder pane behind the dialog get none.
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  };
  overlay.querySelector('.cf-confirm-cancel').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(overlay);
  if (!choices.length) return;

  const from = overlay.querySelector('#cf-import-from');
  const planEl = overlay.querySelector('.cf-import-plan');
  const start = overlay.querySelector('.cf-import-start');
  const batchOn = overlay.querySelector('.cf-import-batch-on');
  const batchSize = overlay.querySelector('.cf-import-batch-size');
  const parallel = overlay.querySelector('.cf-import-parallel');
  const text = overlay.querySelector('.cf-import-text');
  const filesOn = overlay.querySelector('.cf-import-files-on');
  const groupsRow = overlay.querySelector('.cf-import-groups');
  const groupsOn = overlay.querySelector('.cf-import-groups-on');
  const againRow = overlay.querySelector('.cf-import-again');
  const againOn = overlay.querySelector('.cf-import-again-on');
  from.focus();
  // Each request has its own text and its own files choice while the dialog is open
  const requests = {
    short: { text: CF_IMPORT_REQUESTS.short, files: false },
    full: { text: CF_IMPORT_REQUESTS.full, files: true }
  };
  const chosenStyle = () => overlay.querySelector('input[name="cf-import-request"]:checked').value;
  const showRequest = () => {
    text.value = requests[chosenStyle()].text;
    filesOn.checked = requests[chosenStyle()].files;
  };
  showRequest();
  batchOn.addEventListener('change', () => { batchSize.disabled = !batchOn.checked; });
  [batchSize, parallel].forEach(field => field.addEventListener('change', () => cfImportNumber(field)));

  let context;
  try {
    context = await cfMigrationContext();
  } catch (e) {
    console.log('[IMPORT] The data folder was not read:', e.message);
    planEl.textContent = 'Your data folder couldn\'t be read right now. Close this window and try again in a moment.';
    return;
  }
  let plan = null;
  // The accounts whose imported chats were looked up, and the ones being looked up now
  const checked = new Set();
  let checking = null;
  // The checkboxes changed in the chat list: { chat id: checked }
  const picks = new Map();
  // The switches changed there: { chat id: 'chat' or 'cowork' }
  const surfaces = new Map();
  let open = false;
  // With nothing to import, the button recreates the groups. A request with no text cannot be sent.
  const showStart = () => {
    const n = plan.items.length;
    const groups = groupsOn.checked && plan.groups.length > 0;
    start.disabled = n ? !text.value.trim() : !groups;
    start.textContent = n ? `Import ${n}` : (groups ? 'Recreate groups' : 'Import');
  };
  const pick = (ids, on) => {
    ids.forEach(id => picks.set(id, on));
    replan();
  };
  const chatList = cfImportListPane(overlay.querySelector('.cf-import-pane'), split, pick, (id, surface) => {
    surfaces.set(id, surface);
    replan();
  }, (ids) => {
    ids.forEach(id => { picks.delete(id); surfaces.delete(id); });
    replan();
  });
  const replan = () => {
    const choice = choices.find(c => c.value === from.value);
    plan = cfPlanMigration(choice.accounts, context, picks, surfaces);
    const onCount = planEl.contains(document.activeElement);
    planEl.innerHTML = cfImportPlanHtml(plan, choice.accounts, open, checking === choice.value);
    if (onCount) planEl.querySelector('.cf-import-count').focus();
    chatList.show(plan.rows);
    const before = plan.rows.filter(row => row.status === 'imported');
    const again = before.filter(row => row.included).length;
    againRow.hidden = !before.length;
    againRow.querySelector('span').textContent = before.length === 1 ? 'Import the chat imported before again' : `Import the ${before.length} chats imported before again`;
    againOn.checked = again > 0 && again === before.length;
    againOn.indeterminate = again > 0 && again < before.length;
    const n = plan.groups.length;
    groupsRow.hidden = !n;
    groupsRow.querySelector('span').textContent = n === 1 ? 'Recreate 1 group and place its imported chats in it' : `Recreate ${n} groups and place their imported chats in them`;
    showStart();
  };
  const findDeleted = async () => {
    const choice = choices.find(c => c.value === from.value);
    if (checked.has(choice.value) || checking) return;
    const copies = cfMigrationCopies(choice.accounts, context);
    checked.add(choice.value);
    if (!copies.length) return;
    checking = choice.value;
    replan();
    try {
      (await cfFindDeletedChats(copies)).forEach(id => context.deleted.add(id));
    } catch (e) {
      console.log('[IMPORT] The imported chats were not checked for deleted ones:', e.message);
    }
    checking = null;
    replan();
    findDeleted();
  };
  from.addEventListener('change', () => {
    replan();
    findDeleted();
  });
  againOn.addEventListener('change', () => pick(plan.rows.filter(row => row.status === 'imported').map(row => row.id), againOn.checked));
  planEl.addEventListener('click', (e) => {
    if (!e.target.closest('.cf-import-count')) return;
    open = chatList.toggle();
    overlay.querySelector('.cf-import-box').classList.toggle('cf-import-wide', open);
    replan();
  });
  groupsOn.addEventListener('change', showStart);
  text.addEventListener('input', () => {
    requests[chosenStyle()].text = text.value;
    showStart();
  });
  filesOn.addEventListener('change', () => { requests[chosenStyle()].files = filesOn.checked; });
  overlay.querySelectorAll('input[name="cf-import-request"]').forEach(radio => radio.addEventListener('change', () => {
    showRequest();
    showStart();
  }));
  replan();
  // The exports of chats in no account's folders are added once they are read
  cfFindUnsyncedExports(context.byPrefix)
    .then(rows => {
      context.unsynced = rows;
      if (rows.length) checked.clear();
      replan();
    })
    .catch(e => console.log('[IMPORT] The exports of chats not synced yet were not read:', e.message))
    .then(findDeleted);

  start.addEventListener('click', async () => {
    const chosen = chosenStyle();
    const batch = batchOn.checked ? cfImportNumber(batchSize) : 0;
    const atOnce = cfImportNumber(parallel);
    const picked = cls => (overlay.querySelector(cls) || { value: '' }).value;
    const model = picked('.cf-import-model');
    const effort = picked('.cf-import-effort');
    const groups = groupsOn.checked ? plan.groups : [];
    const items = plan.items.map(item => ({ ...item, request: text.value, withFiles: filesOn.checked }));
    close();
    if (!items.length) {
      await cfImportGroupsOnly(context.orgId, groups, plan.placed);
      return;
    }
    // The choice is also the setting under Import from another account in Settings
    await chrome.storage.local.set({ [MIGRATION_REQUEST_KEY]: chosen });
    console.log('[IMPORT] From', from.options[from.selectedIndex].text + ':', items.length, 'queued with the', chosen, 'request,', model || 'the selected model,', effort || 'the selected effort,', atOnce, 'at the same time,', batch ? `pausing after each batch of ${batch}` : 'running to the end');
    await cfStartImportRun(items, { batchSize: batch, parallel: atOnce, model, effort, groups, placed: plan.placed });
  });
}
