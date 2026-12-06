// content/cf-group-store.js
// Asks the page-world script content/cf-claude-store.js for the groups of Claude's sidebar store, and sends it the
// extension's group edits. Claude's sidebar shows an edit at once, and Claude's page saves it to the server.
// Globals: CF_STORE_ANSWER_MS, cfStoreRequestSeq, cfGroupWriteSeq, cfAskClaudeStore, cfReadGroupStore, cfChangeGroups
// Depends on: content/cf-claude-store.js (page world, run from the start of the page), lib/claude-groups.js
// Notes: docs/notes/content/cf-group-store.js.md

// The longest wait for an answer from the page-world script
const CF_STORE_ANSWER_MS = 10000;
let cfStoreRequestSeq = 0;
// Counts the edits sent: a server read that spans an edit is left out of the folder link (content/cf-group-sync.js)
let cfGroupWriteSeq = 0;

// request: { action: 'read' | 'apply', orgId, edits }. Resolves with the answer, or rejects with its error.
function cfAskClaudeStore(request) {
  cfStoreRequestSeq += 1;
  const id = `${Date.now()}-${cfStoreRequestSeq}`;
  return new Promise((resolve, reject) => {
    const onAnswer = (event) => {
      let answer;
      try {
        answer = JSON.parse(event.detail);
      } catch (e) {
        return;
      }
      if (!answer || answer.id !== id) return;
      clearTimeout(timer);
      document.removeEventListener('cf-store-answer', onAnswer);
      if (answer.ok) resolve(answer);
      else reject(new Error(answer.error));
    };
    const timer = setTimeout(() => {
      document.removeEventListener('cf-store-answer', onAnswer);
      reject(new Error(`no answer from the page-world script content/cf-claude-store.js within ${CF_STORE_ANSWER_MS / 1000} seconds`));
    }, CF_STORE_ANSWER_MS);
    document.addEventListener('cf-store-answer', onAnswer);
    document.dispatchEvent(new CustomEvent('cf-store-request', { detail: JSON.stringify({ ...request, id }) }));
  });
}

// The groups Claude's sidebar shows: { store: { state } }, with the fields of Claude's server copy
async function cfReadGroupStore(orgId) {
  const answer = await cfAskClaudeStore({ action: 'read', orgId });
  return { store: { state: answer.state } };
}

// plan(store) returns the edits for the groups Claude's sidebar shows now: { type: 'create', name, mode },
// { type: 'rename', groupId, name }, { type: 'delete', groupId } or { type: 'assign', key, groupId, order, ordered }.
// Returns the store after the edits with applied (the number of edits sent), created (the new groups' ids) and left
// (the edits of groups missing from Claude's store).
async function cfChangeGroups(orgId, plan) {
  const { store } = await cfReadGroupStore(orgId);
  const edits = plan(store);
  if (!edits.length) return { state: store.state, applied: 0, created: [], left: [] };
  cfGroupWriteSeq += 1;
  const answer = await cfAskClaudeStore({ action: 'apply', orgId, edits });
  return { state: answer.state, applied: edits.length, created: answer.created || [], left: answer.left || [] };
}
