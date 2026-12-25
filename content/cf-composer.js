// content/cf-composer.js
// Drives Claude's message composer on /new for an import run and the organize request.
// Globals: CF_COMPOSER, cfSleep, cfWaitFor, cfIsShown, cfComposerParts, cfComposerReady, cfSurfaceGroup, cfSelectSurface,
//          cfSurfaceChecked, cfAttachFile, cfInsertPrompt, cfSendWhenReady, cfWaitForNewConversation, cfWaitForReplyDone
// Depends on: content/cf-text.js (cfStripGlyphs)
// Notes: docs/notes/content/cf-composer.js.md

// Selectors measured on claude.ai's /new page; see the notes for the measurement
const CF_COMPOSER = {
  input: '[data-testid="chat-input"]',
  file: 'input[data-testid="file-upload"]',
  send: 'button[data-testid="chat-input-send"]',
  surface: '[role="radiogroup"][aria-label="Surface"]',
  thumbnail: '[data-testid="file-thumbnail"]',
  stop: 'button[aria-label*="Stop" i]',
  reply: '[data-testid="assistant-message"]'
};

function cfSleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Polls until check() returns something truthy, or returns null at the timeout
async function cfWaitFor(check, timeoutMs, intervalMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = check();
    if (value) return value;
    await cfSleep(intervalMs || 250);
  }
  return null;
}

function cfIsShown(el) {
  return !!el && el.checkVisibility({ visibilityProperty: true }) && !el.closest('[inert], [aria-hidden="true"]');
}

// { input, file, scope } of the message box on view, or null. The page holds one box for Chat and one for Cowork, each
// in its own main element, and the one of the surface not selected is hidden.
function cfComposerParts() {
  const input = Array.from(document.querySelectorAll(CF_COMPOSER.input)).find(cfIsShown);
  if (!input) return null;
  const scope = input.closest('main') || document.body;
  const file = scope.querySelector(CF_COMPOSER.file);
  return file ? { input, file, scope } : null;
}

// Ready means the same message box is on view for 2 checks in a row, with its file input and, when surface is given,
// with that surface checked. The send button is waited for later, in cfSendWhenReady.
async function cfComposerReady(timeoutMs, surface) {
  let last = null;
  return cfWaitFor(() => {
    const parts = cfComposerParts();
    const right = parts && (!surface || cfSurfaceChecked(surface));
    const same = right && parts.input === last;
    last = right ? parts.input : null;
    return same ? parts : null;
  }, timeoutMs, 300);
}

function cfSurfaceGroup() {
  return Array.from(document.querySelectorAll(CF_COMPOSER.surface)).find(cfIsShown) || null;
}

// label: 'chat' or 'cowork'. A page without the Surface group has one message box for both, and either label is right
// there. The group can be drawn after the box, so it is waited for.
async function cfSelectSurface(label) {
  const group = await cfWaitFor(cfSurfaceGroup, 3000, 200);
  if (!group) return true;
  const radio = Array.from(group.querySelectorAll('[role="radio"]'))
    .find(el => cfStripGlyphs(el.textContent).toLowerCase() === label);
  if (!radio) return false;
  if (radio.getAttribute('aria-checked') !== 'true') radio.click();
  return true;
}

// True once the Surface group shows the label as checked, or when the page has no Surface group
function cfSurfaceChecked(label) {
  const group = cfSurfaceGroup();
  if (!group) return true;
  return Array.from(group.querySelectorAll('[role="radio"]'))
    .some(el => cfStripGlyphs(el.textContent).toLowerCase() === label && el.getAttribute('aria-checked') === 'true');
}

// Sets the transcript, and the extra files of an import (content/cf-import-files.js), on Claude's own upload input
// in one change; the page's change handler attaches them. The send button waits for their uploads (cfSendWhenReady).
async function cfAttachFile(parts, filename, text, extraFiles) {
  const count = () => parts.scope.querySelectorAll(CF_COMPOSER.thumbnail).length;
  const before = count();
  const transfer = new DataTransfer();
  transfer.items.add(new File([text], filename, { type: 'text/markdown' }));
  (extraFiles || []).forEach(file => transfer.items.add(file));
  parts.file.files = transfer.files;
  parts.file.dispatchEvent(new Event('change', { bubbles: true }));
  const attached = await cfWaitFor(() => count() > before, 20000, 250);
  return !!attached;
}

// The result is the browser's own answer for the insert: false means the text was not inserted.
// On a /new tab that had just loaded, Claude's editor drew the inserted text 100 ms after insertText
// returned true (measured 2026-10-31). The box's text is therefore not read back to judge the insert.
function cfInsertPrompt(input, text) {
  input.focus();
  return document.execCommand('insertText', false, text);
}

// Sends once the send button of the box on view is enabled and the box shows the typed request. The button is
// disabled while an attachment uploads; with an attachment it is enabled before the editor has drawn
// the request, and a click then sent the attachment alone (harness, 2026-11-01).
// Returns null once sent, or what was missing at the last check.
async function cfSendWhenReady(timeoutMs, text) {
  const start = cfStripGlyphs(text || '').slice(0, 40);
  let missing = 'no message box was on view';
  const send = await cfWaitFor(() => {
    const parts = cfComposerParts();
    if (!parts) {
      missing = 'no message box was on view';
      return null;
    }
    const btn = parts.scope.querySelector(CF_COMPOSER.send);
    if (start && !cfStripGlyphs(parts.input.innerText).startsWith(start)) missing = 'the message box did not show the request';
    else if (!btn) missing = 'the send button was not on the page';
    else if (btn.disabled) missing = 'the send button was disabled';
    else return btn;
    return null;
  }, timeoutMs, 300);
  if (!send) return missing;
  send.click();
  return null;
}

// The page address is /chat/<uuid> once a chat exists and /cowork/<id> once a Cowork task does
async function cfWaitForNewConversation(timeoutMs) {
  return cfWaitFor(() => {
    const path = window.location.pathname;
    const match = path.match(/^\/chat\/([0-9a-f-]{36})/i) || path.match(/^\/cowork\/(cse_[A-Za-z0-9]+)/);
    return match ? match[1] : null;
  }, timeoutMs, 300);
}

// A reply is done once a reply is on the page and the stop button is absent for two checks in a row
async function cfWaitForReplyDone(timeoutMs) {
  let quietChecks = 0;
  const done = await cfWaitFor(() => {
    const streaming = !!document.querySelector(CF_COMPOSER.stop);
    const replied = !!document.querySelector(CF_COMPOSER.reply);
    quietChecks = !streaming && replied ? quietChecks + 1 : 0;
    return quietChecks >= 2;
  }, timeoutMs, 1000);
  return !!done;
}
