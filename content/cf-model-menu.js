// content/cf-model-menu.js
// Reads and sets the model and effort in the model menu of Claude's message box.
// Globals: CF_MODEL_LIST_KEY, CF_MODEL_LIST_MS, cfModelButton, cfMenuItemName, cfShownMenus, cfPressMenuItem, cfWaitForMenu,
//          cfOpenModelMenu, cfOpenModelSubmenu, cfCloseModelMenu, cfMenuChoices, cfReadModelMenu, cfModelList,
//          cfModelIsSet, cfPickFromModelMenu, cfChooseModel
// Depends on: content/cf-composer.js (cfComposerReady, cfComposerParts, cfIsShown, cfWaitFor), content/cf-text.js (cfStripGlyphs)
// Notes: docs/notes/content/cf-model-menu.js.md

// { at, models, efforts } as last read from the menu, and how long that is used before the menu is read again
const CF_MODEL_LIST_KEY = 'cfModelList';
const CF_MODEL_LIST_MS = 24 * 60 * 60 * 1000;

// Its label is "Model: Opus 5.6 Medium", the model and the effort
function cfModelButton() {
  const parts = cfComposerParts();
  return parts ? parts.scope.querySelector('button[aria-label^="Model: "]') : null;
}

// The first text of a menu item. A description or a badge comes after it.
function cfMenuItemName(item) {
  const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = cfStripGlyphs(walker.currentNode.nodeValue);
    if (text) return text;
  }
  return '';
}

function cfShownMenus() {
  return Array.from(document.querySelectorAll('[role="menu"]')).filter(cfIsShown);
}

// The events of a mouse click, in their order. The menu's button opens on the first one, its items act on the last.
function cfPressMenuItem(el) {
  const at = { bubbles: true, cancelable: true, composed: true, button: 0, pointerType: 'mouse', isPrimary: true };
  el.dispatchEvent(new PointerEvent('pointerdown', at));
  el.dispatchEvent(new MouseEvent('mousedown', at));
  el.dispatchEvent(new PointerEvent('pointerup', at));
  el.dispatchEvent(new MouseEvent('mouseup', at));
  el.click();
}

// The menu shown after pressing el and missing from before, or null. A press without effect is followed by the key.
async function cfWaitForMenu(el, before, key) {
  const added = () => cfShownMenus().find(menu => !before.includes(menu));
  cfPressMenuItem(el);
  const menu = await cfWaitFor(added, 1000, 50);
  if (menu) return menu;
  el.focus();
  el.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }));
  return cfWaitFor(added, 1000, 50);
}

async function cfOpenModelMenu() {
  const button = cfModelButton();
  return button ? cfWaitForMenu(button, cfShownMenus(), 'ArrowDown') : null;
}

// name: 'Effort' or 'More models'. A model without effort levels has no Effort item.
async function cfOpenModelSubmenu(menu, name) {
  const item = Array.from(menu.querySelectorAll('[role="menuitem"]')).find(el => cfMenuItemName(el) === name);
  return item ? cfWaitForMenu(item, cfShownMenus(), 'ArrowRight') : null;
}

async function cfCloseModelMenu() {
  for (let i = 0; i < 3 && cfShownMenus().length; i++) {
    const open = cfShownMenus().pop();
    open.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    await cfWaitFor(() => !cfShownMenus().includes(open), 500, 50);
  }
}

function cfMenuChoices(menu) {
  return menu ? Array.from(menu.querySelectorAll('[role="menuitemradio"]')) : [];
}

// { models, efforts } by name, or null when the menu did not open
async function cfReadModelMenu() {
  const menu = await cfOpenModelMenu();
  if (!menu) return null;
  const models = cfMenuChoices(menu).map(cfMenuItemName);
  const efforts = cfMenuChoices(await cfOpenModelSubmenu(menu, 'Effort')).map(cfMenuItemName);
  const more = cfMenuChoices(await cfOpenModelSubmenu(menu, 'More models')).map(cfMenuItemName);
  await cfCloseModelMenu();
  return { models: Array.from(new Set(models.concat(more))), efforts };
}

// The list for the import dialog. It is read from the menu once a day on a page with a message box, and the stored one
// is used in the meantime and on other pages.
async function cfModelList() {
  const none = { models: [], efforts: [] };
  try {
    const stored = (await chrome.storage.local.get(CF_MODEL_LIST_KEY))[CF_MODEL_LIST_KEY] || null;
    if (stored && Date.now() - stored.at < CF_MODEL_LIST_MS) return stored;
    if (!await cfComposerReady(window.location.pathname === '/new' ? 5000 : 700)) return stored || none;
    const read = await cfReadModelMenu();
    if (!read || !read.models.length) return stored || none;
    await chrome.storage.local.set({ [CF_MODEL_LIST_KEY]: { at: Date.now(), ...read } });
    return read;
  } catch (e) {
    console.log('[IMPORT] The model menu was not read:', e.message);
    return none;
  }
}

// kind: 'model' or 'effort'
function cfModelIsSet(kind, name) {
  const button = cfModelButton();
  const label = button ? `${cfStripGlyphs(button.getAttribute('aria-label'))} ` : '';
  return kind === 'model' ? label.startsWith(`Model: ${name} `) : label.endsWith(` ${name} `);
}

// True once the button's label has the choice
async function cfPickFromModelMenu(kind, name) {
  if (cfModelIsSet(kind, name)) return true;
  const menu = await cfOpenModelMenu();
  if (!menu) return false;
  const find = within => cfMenuChoices(within).find(item => cfMenuItemName(item) === name);
  let item = kind === 'model' ? find(menu) : null;
  if (!item) item = find(await cfOpenModelSubmenu(menu, kind === 'model' ? 'More models' : 'Effort'));
  if (item) cfPressMenuItem(item);
  const set = !!item && !!await cfWaitFor(() => cfModelIsSet(kind, name), 5000, 100);
  await cfCloseModelMenu();
  return set;
}

// model and effort: names from the menu, or '' for the one selected in Claude. Returns the name that could not be set,
// or null.
async function cfChooseModel(model, effort) {
  if (model && !await cfPickFromModelMenu('model', model)) return model;
  if (effort && !await cfPickFromModelMenu('effort', effort)) return `${effort} effort`;
  return null;
}
