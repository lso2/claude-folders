// content/cf-boot.js
// Confirms every content-script part loaded, then starts the extension on this page.
// Globals: CF_PART_CHECKS, cfBootCheck
// Depends on: every file listed before it in manifest.json content_scripts
// Notes: docs/notes/content/cf-boot.js.md

// One function from each part, in manifest order; 'undefined' means that file did not load
const CF_PART_CHECKS = [
  ['lib/file-refs.js', typeof cfResolveFileRefs],
  ['lib/file-names.js', typeof cfSafeFileName],
  ['lib/chat-markdown.js', typeof convertToMarkdown],
  ['lib/chat-blocks.js', typeof mdBlockToText],
  ['lib/chat-files.js', typeof cfChatFileItems],
  ['lib/cowork-files.js', typeof cfCoworkFileItems],
  ['lib/file-save.js', typeof cfSaveFileItems],
  ['lib/cowork-api.js', typeof fetchCoworkEvents],
  ['lib/cowork-markdown.js', typeof coworkToMarkdown],
  ['lib/cowork-export.js', typeof exportCoworkSession],
  ['lib/chat-exporter.js', typeof fetchConversationData],
  ['lib/claude-groups.js', typeof cfReadServerGroups],
  ['lib/share-snapshots.js', typeof fetchSnapshot],
  ['lib/storage-keys.js', typeof EXPORT_STATE_KEY === 'string' ? 'function' : 'undefined'],
  ['lib/color-variants.js', typeof cfApplyButtonColor],
  ['lib/select-size.js', typeof cfSizeSelect],
  ['lib/button-color.js', typeof cfLoadButtonColor],
  ['lib/account-view.js', typeof cfFoldersForView],
  ['lib/account-view-store.js', typeof cfReadAccountView],
  ['lib/export-state.js', typeof recordExports],
  ['lib/organize-prompt.js', typeof cfBuildOrganizePrompt],
  ['lib/organize-apply.js', typeof applyCategorization],
  ['lib/organize-json.js', typeof cfParseOrganizeJson],
  ['lib/shell-address.js', typeof cfShellItemKey],
  ['content/cf-state.js', typeof CF_FOLDER_ICON_PATH === 'string' ? 'function' : 'undefined'],
  ['content/cf-text.js', typeof cfEscapeHtml],
  ['content/cf-tooltip.js', typeof cfSetTooltip],
  ['content/cf-routes.js', typeof cfConversationRef],
  ['content/cf-account.js', typeof cfInitAccount],
  ['content/cf-notify.js', typeof cfNotifyAction],
  ['content/cf-data.js', typeof loadData],
  ['content/cf-account-info.js', typeof scrapeUserInfo],
  ['content/cf-pending.js', typeof checkPendingSync],
  ['content/cf-styles.js', typeof injectStyles],
  ['content/cf-account-view.js', typeof cfRenderAccountSelect],
  ['content/cf-sidebar.js', typeof injectSidebar],
  ['content/cf-header-buttons.js', typeof cfInjectHeaderButtons],
  ['content/cf-panel-host.js', typeof cfPanelHost],
  ['content/cf-panel.js', typeof renderPanelContent],
  ['content/cf-folder-pane.js', typeof cfOpenFolderPane],
  ['content/cf-group-store.js', typeof cfChangeGroups],
  ['content/cf-groups-panel.js', typeof toggleGroupsPanel],
  ['content/cf-group-pane.js', typeof cfOpenGroupPane],
  ['content/cf-group-sync.js', typeof cfStartGroupSync],
  ['content/cf-push.js', typeof cfUpdatePush],
  ['content/cf-drag.js', typeof cfOnDragStart],
  ['content/cf-group-drop.js', typeof cfPlaceInList],
  ['content/cf-sidebar-drag.js', typeof cfOnPointerDownForDrag],
  ['content/cf-chat.js', typeof injectChatButton],
  ['content/cf-picker.js', typeof showFolderPicker],
  ['content/cf-url-watch.js', typeof observeUrlChanges],
  ['content/cf-export-records.js', typeof markChatAsExported],
  ['content/cf-disk.js', typeof cfSaveExport],
  ['content/cf-export-files.js', typeof cfSaveExportFiles],
  ['content/cf-reveal.js', typeof cfRevealExport],
  ['content/cf-export.js', typeof handleExportCurrentChat],
  ['content/cf-export-state.js', typeof cfRefreshPageExportButton],
  ['content/cf-run-state.js', typeof cfRunStart],
  ['content/cf-export-check.js', typeof cfCheckNewestTurns],
  ['content/cf-export-run.js', typeof cfExportChatList],
  ['content/cf-export-messages.js', typeof cfOnExportMessage],
  ['content/cf-organize.js', typeof askClaudeToOrganize],
  ['content/cf-organize-modal.js', typeof showApplyCategoriesModal],
  ['content/cf-organize-auto.js', typeof cfSendOrganizeRequest],
  ['content/cf-panel-analytics.js', typeof renderPanelAnalytics],
  ['content/cf-cowork-sync.js', typeof cfCollectCoworkSessions],
  ['content/cf-sync.js', typeof scrapeRecentsPage],
  ['content/cf-sync-summary.js', typeof showSyncSuccessModal],
  ['content/cf-monitor.js', typeof startNewChatMonitor],
  ['content/cf-composer.js', typeof cfComposerReady],
  ['content/cf-shell-capture.js', typeof cfStartShellCapture],
  ['content/cf-shell-address.js', typeof cfWatchShellClicks],
  ['content/cf-shell-replay.js', typeof cfRunShellRequest],
  ['content/cf-import-registry.js', typeof cfReconcileImported],
  ['content/cf-import-deleted.js', typeof cfFindDeletedChats],
  ['content/cf-import.js', typeof cfImportSharePage],
  ['content/cf-import-record.js', typeof cfImportRunNote],
  ['content/cf-import-controls.js', typeof cfShowImportBar],
  ['content/cf-import-watch.js', typeof cfWatchImport],
  ['content/cf-import-groups.js', typeof cfRecreateGroups],
  ['lib/zip-store.js', typeof cfZipStore],
  ['content/cf-import-files.js', typeof cfImportFiles],
  ['content/cf-cowork-import.js', typeof cfCoworkImportSource],
  ['content/cf-migrate-source.js', typeof cfMigrateImportSource],
  ['content/cf-migrate.js', typeof cfPlanMigration],
  ['content/cf-import-list.js', typeof cfImportListPane],
  ['content/cf-import-dialog.js', typeof cfOpenImportDialog],
  ['content/cf-migrate-button.js', typeof cfStartMigration],
  ['content/cf-project-import.js', typeof cfCheckProjectImport],
  ['content/cf-build-check.js', typeof cfCheckBackgroundBuild],
  ['content/cf-tab-request.js', typeof cfTakeTabRequest],
  ['content/cf-core.js', typeof init]
];

// The version shows which build Chrome loaded after an update was applied
function cfBootCheck() {
  const version = chrome.runtime.getManifest().version;
  const missing = CF_PART_CHECKS.filter(([, kind]) => kind !== 'function').map(([file]) => file);
  if (missing.length) console.log(`[BOOT] Claude Folders ${version}: parts that did not load: ${missing.join(', ')}`);
  else console.log(`[BOOT] Claude Folders ${version}: all ${CF_PART_CHECKS.length} parts loaded`);
}

cfBootCheck();
init();
cfCheckBackgroundBuild();
