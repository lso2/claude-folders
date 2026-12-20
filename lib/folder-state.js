// lib/folder-state.js
// The background writer's access to the data folder as one status line, for the popup, the settings page and the Help tab.
// Globals: cfReadWriterState, cfDescribeWriter
// Depends on: background.js (checkWriteAccess, answered by lib/handle-storage.js cfFolderState)
// Notes: docs/notes/lib/folder-state.js.md

// The writer's answer, or { success: false, error } when the background did not give one
async function cfReadWriterState() {
  try {
    return (await chrome.runtime.sendMessage({ action: 'checkWriteAccess' })) || { success: false, error: 'no response' };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// state: 'unreachable', 'unreadable', 'none', 'prompt' (any access short of granted) or 'granted'. The reason of an
// unreachable or unreadable state goes to the console, and the text says what is known in plain words.
function cfDescribeWriter(writer) {
  if (!writer || !writer.success) {
    console.log('[ACCESS] The folder check had no answer:', (writer && writer.error) || 'no response');
    return { state: 'unreachable', text: 'Claude Folders couldn\'t check your data folder just now. Please try again in a moment.' };
  }
  const refusal = writer.refusal;
  // A folder handle can have an empty name, as the root of the browser's private storage does
  const folder = writer.folderName || '(no name)';
  if (refusal && refusal.code === 'unreadable') {
    console.log('[ACCESS] The data folder was not read:', refusal.error);
    return { state: 'unreadable', text: 'Claude Folders can\'t open your data folder right now. Choose it again in the Data folder section.' };
  }
  if (refusal && refusal.code === 'no-folder') return { state: 'none', text: 'No data folder.' };
  if (refusal) return { state: 'prompt', text: `Data folder: ${folder}. Allow on every visit is next.` };
  return { state: 'granted', text: `Data folder: ${folder}. Access: allowed.` };
}
