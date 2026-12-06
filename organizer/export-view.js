// organizer/export-view.js
// Shows one exported chat named in the page address, read through the background's folder writer.
// Globals: exportViewParams, loadExportView, showExportFile
// Depends on: lib/export-page.js (cfShowExportPage, cfShowExportProblem), lib/export-render.js (the page's .header-bar),
//             background.js (readExportFile, helperStatus, revealExport)
// Notes: docs/notes/organizer/export-view.js.md

// ?file=<export file name in chats/>&title=<chat title>, set by organizer/viewer.js
const exportViewParams = new URLSearchParams(location.search);

async function loadExportView() {
  const file = exportViewParams.get('file') || '';
  const title = exportViewParams.get('title') || file;
  if (!file) {
    cfShowExportProblem('No export named', 'The page address has no file parameter.', null);
    return;
  }
  let res = null;
  try {
    res = await chrome.runtime.sendMessage({ action: 'readExportFile', filename: file });
  } catch (e) {
    res = { success: false, error: e.message };
  }
  if (!res || !res.success) {
    cfShowExportProblem('Export not opened', `${file} could not be read: ${(res && res.error) || 'the background answered nothing'}`,
      { label: 'Try again', run: loadExportView });
    return;
  }
  cfShowExportPage(title, res.content);
  await showExportFile(file);
}

// The export's file under the page's top bar. Show in folder appears when Claude Folders Helper answers and finds the
// data folder (lib/helper-host.js), and opens File Explorer at the file.
async function showExportFile(file) {
  const bar = document.querySelector('.header-bar');
  if (!bar) return;
  const line = document.createElement('div');
  line.className = 'export-file';
  const name = document.createElement('span');
  name.textContent = `File: chats/${file}`;
  line.appendChild(name);
  bar.after(line);
  let status = null;
  try {
    status = await chrome.runtime.sendMessage({ action: 'helperStatus' });
  } catch (e) {
    console.log('[EXPORT VIEW] The helper state was not read:', e.message);
  }
  if (!status || !status.ready) return;
  if (status.folderName) name.textContent = `File: ${status.folderName}/chats/${file}`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'export-file-btn';
  btn.textContent = 'Show in folder';
  btn.addEventListener('click', async () => {
    const res = await chrome.runtime.sendMessage({ action: 'revealExport', filename: file, prefix: null })
      .catch(e => ({ success: false, error: e.message }));
    if (!res || !res.success) name.textContent = `File: chats/${file}. File Explorer was not opened: ${(res && res.error) || 'the background answered nothing'}`;
  });
  line.appendChild(btn);
}

loadExportView();
