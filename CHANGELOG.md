# Changelog

All notable changes to Claude Folders.

## 1.9.5

**Exports**

- Added export progress to the Export button.
- Fixed long exports shown as finished too early.
- Fixed parallel exports of the same chat.
- Fixed exports recorded under another chat opened during the export.
- Fixed duplicate files when a renamed chat is exported again.
- Added the Saved notice to exports that finish in a background tab.
- Added support for exports over 64 MB.

**Claude Folders Helper 1.0.1**

- Fixed Show in folder for the Chrome Web Store copy when the helper was installed first.

## 1.9.4

**Exports**

- Added Clean up exports, a filter for foul language with an editable word list.
- Added replacement rules for swapping one word for another.
- Added cleanup of repeated punctuation, all caps and repeated lines.
- Added removal of file contents and command results.
- Added cleanup of existing exports, with pause, resume and stop.

## 1.9.3

**Import from another account**

- Fixed newly exported chats missing from the import list.
- Exports of chats that were never synced are listed too.

**Exports**

- Exporting a chat from its page adds it to Unsorted Chats when it is in no folder.

## 1.9.2

**Import from another account**

- Fixed imports failing when claude.ai opened on the other of Chat and Cowork.
- Fixed a chat's transcript being attached twice after a failed import.
- Added a choice of model and effort for the imported chats.
- Added a Default button to the chat list.
- Each chat in the list can be imported as a chat or as a Cowork task.
- Imports work on a claude.ai page with one message box for chats and tasks.
- An import pauses when the message box has your own unsent message.
- Fixed Cowork tasks counting as finished before Claude's reply.
- Groups can be recreated in an account that never had any.
- The Log tab shows the reason a chat wasn't imported.

**Ask Claude to Organize**

- Fixed the request going to the wrong message box when claude.ai opened on Cowork.

## 1.9.1

**Import from another account**

- A chat whose imported copy was deleted in Claude can be imported again.
- Chats imported before can be imported again with a checkbox.
- Added a list of the account's chats, for choosing the ones to import.

**Sync**

- Chats recorded as not found are tried again by a forced resync, and by any sync that lists them.
- The sync result says when a chat list wasn't read to the end.

**Exports**

- Chats whose IDs start with the same 8 characters each get their own export file.
- Messages added to a chat while it is being exported are picked up by the next sync.
- An export is never written over the file of another chat.
- Downloading a renamed chat in the organizer updates its existing export.

**Development**

- Added tests of the exports, the chat list and the account import.
- Thanks to Cody Dracars for the report, the export protections and the tests.

## 1.9.0

**Import from another account**

- The other account's sidebar groups are recreated, and imported chats are placed in them.
- Several chats can be imported at the same time, 3 by default.
- The text of the Short and Reconstruct requests can be edited before importing.
- Shortened the default text of both requests.
- Saved images and files can be attached with the Short request too.
- Pause and Resume take effect right away.
- The import's progress bar can be hidden with ×.

**Progress bar**

- Moved the sync and import progress bar to the top of the page.

## 1.8.0

**Exports**

- Pasted text is kept in each export as a collapsed card where it was pasted.
- Pasted images, images Claude showed, artifacts, uploads and the files on Claude's computer are saved beside each export.
- Each export links its saved images and files at the places they appeared in the chat.
- Thinking, tool calls, tool results and every other part of a chat are kept in the export.
- Cowork exports save the images and files attached or sent in the session.
- Fixed exports named "Claude" when exported from the chat page.

**View Offline**

- View Offline shows the chat as an HTML chat with collapsible messages.
- Claude's process and code blocks start collapsed.
- Images show in the chat and open in a viewer with zoom.
- A Files section lists every file saved with the chat.
- View Offline opens the chat inside the organizer and the offline library.
- The sidebar shows the chat's outline and the other chats in its folders and groups.

**Chat pages**

- Each export gets an HTML chat page in the chats folder that opens in a browser without the extension.
- Exports already in the folder get chat pages too.

**Import from another account**

- The Reconstruct request attaches the chat's saved images, files, artifacts and pasted text with its transcript.

**Groups**

- Fixed the Groups pane not loading groups.
- Changes made in the Groups pane show in Claude's sidebar right away.

**Messages**

- Notices and results use plain wording with no technical details.

## 1.7.2

**Sync**

- Export files that are current on disk are skipped when this browser has no record of them.
- The Log tab lists export files recorded as already current on disk.
- The popup's sync icon counts Cowork and Claude Code sessions with activity after their export.

**Chat and session pages**

- Fixed the export button staying green after an export.
- Fixed Export and Add to folder appearing in Claude's sidebar header on Cowork pages.

**Organizer search**

- View export and Show in folder open the newest of a chat's export files.

## 1.7.1

**Data folder access**

- A new install opens the popup on its data folder setup.
- Choose data folder opens the folder picker in the popup and on the settings page.
- The Allow on every visit page opens after a folder is chosen, and saving then works through browser restarts.
- The popup's folder access banner was replaced by a notice shown only while the data folder's access has ended.
- Allow on every visit can be chosen again after Don't allow.
- An update of the extension opens the Allow on every visit page when the data folder's access has ended.
- Allow folder access in the organizer's search shows the browser's prompt in the organizer.
- Removed the folder access buttons from claude.ai.
- Error messages and notices are shown without a red background.

**Sync**

- The check before exporting shows each step and each Cowork session it reads for a new turn.
- Cowork sessions are read for their newest turn 4 at a time.
- Pause and Stop work during the check.
- Fixed the sync stopping at "Checking N chats against the files on disk" for a Cowork session with no export record.
- An error during a sync ends it and shows the error on the sync bar.
- A Cowork export in an older format is written again.
- A Cowork read with no answer within 60 seconds ends with an error.
- A chats folder that cannot be listed stops the export with its error.

**Notices**

- The Saved notice after an export is removed after 6 seconds.

**Popup**

- The popup draws its folders without waiting for the data file to be saved.

**Organizer search**

- Search matches the text typed exactly, punctuation and single characters included.
- Text in double quotes matches as one phrase.
- Snippets mark every match and show JSON text in exports without escape codes.
- The folder cards and the Cards and List views use the same matching as the chat list.
- The offline library runs a typed search again once its folder access is allowed.
- Each listed chat shows its first and last message dates, with the date the list is sorted on in bold.
- Each listed chat names its account while more than one account is shown.
- Snippets show the matching message as plain text with its speaker, without the export header.
- Clicking a listed chat's title opens its export.
- View export appears before the exports are indexed.
- Show in folder opens File Explorer at a chat's export, from the chat list and from the export's page, with Claude Folders Helper.
- View chat is on every listed chat, other accounts' chats included.
- Download exports a listed chat of this account that has no export.
- Downloading one chat uses the chat's own organization.
- Another account's chats are sorted by their dates.
- Sort by Most recent message and Oldest message are named Last message and First message.

**Groups**

- Group changes made in the Groups panel and by dragging show in Claude's sidebar without a reload.
- Group changes from linked folder edits show in Claude's sidebar without a reload.
- New groups made on a chats page are chat groups in Claude.
- The Groups panel lists each group's chats in the order Claude's sidebar shows.
- Fixed the group pane closing when a chat is taken out with ×.

## 1.7.0

**Claude groups**

- Added the Groups row to Claude's sidebar, with a panel of Claude's sidebar groups and a pane for each group's chats.
- Groups in the Groups panel expand in place to list their chats.
- Added Folders and Groups buttons to the header of Claude's sidebar, with a setting to hide them.
- Groups can be created, renamed and deleted in the Groups panel, and a chat can be taken out of its group.
- Added Sync Claude groups with folders to the settings page, on by default.
- Each Claude group has a folder of the same name in the Claude groups category, and a change to either one changes the other.
- A chat taken out of a group is put back in its earlier folder.
- Organize with Claude does not move the chats of group folders.

**Drag and drop**

- Chats can be dragged from the Chats page or Claude's sidebar onto the Folders and Groups panels and their panes.
- Chats on the Chats page can be dragged onto a group in Claude's sidebar.
- Closed groups open while a dragged chat is held over them.
- A chat dropped between 2 chats of a group is placed there, in the Groups panel and in Claude's sidebar.

**Chats page**

- With the Folders or Groups panel open, the chat list is placed to its right.

**Organizer**

- The organizer's sidebar matches Claude's sidebar, with its Pinned, group, and Ungrouped sections.
- Sections of the organizer's sidebar open and close, and each choice is saved.
- Added a Groups row to the organizer's sidebar for the folders of Claude's groups.
- The collapse button is before the name in the organizer, the settings page, and the offline library.

**Sync result**

- The Cowork and Claude Code session counts are listed under the account's total.
- The sync result shows Claude's project limit for free plans as "Free Claude accounts can only access…".

**Data folder access**

- The settings page's Data folder section is the one place to choose the data folder and allow its access.
- Removed the Data Folder Access window.
- Removed the export queue and the sync run that waited for folder access.
- The popup's folder buttons and the claude.ai folder notices open the Data folder section.
- The Help tab shows Allow access only while the chosen folder needs it.

**Settings page**

- Added Hide the new chats notice on claude.ai while automatic sync is on, checked by default.
- Data folder is the first section of the Settings tab, followed by Claude groups.

**README**

- Moved the feature descriptions to FEATURES.md.
- Added a Download section with GitHub releases and Chrome Web Store buttons, and a Latest Release badge.
- Added a link to the walkthrough video on YouTube.
- Listed Chrome and Edge 119, Brave 1.60, and Opera 105 as the minimum versions.
- Replaced the screenshots with the 1.7.0 interface.
- Added a table of contents with collapsible subsections.
- Added the screenshots and descriptions of each feature to the Usage section.

**Fixes**

- Fixed Export failing to save.
- Fixed the missing Sync Now button on the new chats notice.
- Fixed chats and Cowork sessions reported as needing an update with no new messages.
- Fixed folder changes lost after the extension was idle.
- Fixed the organize buttons flashing when the Folders panel opens with them hidden.
- Fixed Add to folder on a chat page dropping the chat's organization, project, and dates.
- Fixed a placeholder name in the account row of the organizer and the offline library before the first claude.ai visit.

## 1.6.3

**Claude Code sessions**

- Sync and Export include Claude Code sessions on the web, with each message's date and time.
- Claude Code session pages show Export and Add to folder beside the session title.
- Claude Code sessions link to their claude.ai/code page and have a Claude Code label in the Folders panel.
- The sync result counts Cowork and Claude Code sessions on separate lines.
- New Claude Code sessions in the sidebar count toward the Sync Now notice.

## 1.6.1

**Organizer**

- View Offline is #a77429, and View chat is #515151 with white text.
- New colors for the top bar buttons, Import from another account, the folder cards, the active category chip and the avatar.
- Categories is the home's first view and opens by default, followed by Cards and List.
- Moved Filter categories and the folder sort up beside the view buttons.
- Filter categories narrows the folder cards too.
- Hid category chips with no folders.
- Fixed the extra row on chat cards with a tag.
- Fixed the layout on narrow windows.
- View Offline opens a page that keeps the chat on reload.

**Popup and claude.ai**

- The option under the pointer in every dropdown has the page's accent color.
- Added the account dropdown to the popup.
- The account choice is shared and remembered by the popup, the Folders panel and the organizer.
- Hid category chips with no folders in the popup.
- Popup category rows and folders have a gray hover with white text.
- Removed the Import Cowork chats button from Chats and tasks.
- A sync stopped by folder access offers Grant access and runs again once access is granted.

**Settings page**

- Added Button color, with six preset circles and a custom picker.
- Every orange in the extension is a CSS relative color of the chosen Button color, with its own offset from the default orange.
- Custom color variants keep the chosen hue and are never more saturated than the chosen color.
- Added Apply to the organizer under Button color, off by default.
- Added the Log tab with syncs, exports, imports, folder changes, folder access and settings changes.
- The log keeps the last 50,000 entries, with pages and a Per page dropdown.
- Added kind chips to the log, which filter its entries by one or more kinds.
- Log entries have their own kinds in place of Settings, entries already logged included.
- Hid the section chips on tabs with one section.
- Fixed the header and footer on narrow windows.

**Offline view**

- The chat view's top bar is #d1861c.
- The offline library's View Offline and View chat buttons use the organizer's colors.
- The offline library has the organizer's Categories, Cards and List views, Filter categories, category counts, Sort by and content search.
- The offline library's folder pages, sidebar, Analytics button and footer match the organizer.
- The offline library in the data folder is updated when the extension is updated or reloaded.
- The offline library has the organizer's account dropdown and shows every account's folders.
- Fixed the offline library keeping old files when one of its files was not written.

**README**

- Added screenshots of the organizer, settings page, offline library and popup.

## 1.6.0

**Markdown export**

- Added the date and time of each message under its Human and Claude heading.
- The Exported line shows the local date and time of the export.
- Sync and Export folder update exports that have no message timestamps or are older than the chat.
- Export Update appears on chats whose export has no message timestamps.
- Sync and Export folder progress reads Updating for exports written again and Exporting for new ones.

**Organizer**

- Added the top bar to the analytics and folder pages.
- Clicking Analytics on the analytics page returns to the folders.
- Added All, Titles and Content to the search's chat list.
- Added a caret that collapses the search's chat list.
- Added a progress bar while the search reads the chat exports.
- Added Sort by to the search's chat list: best match, name, most recent message, oldest message and export date, each ascending or descending.
- The account dropdown filters the search's chat list.
- Titles of another account's chats in the search open their export.
- Chat rows show the date and time of the chat's last change.
- Fixed "CodeUpgrade" in the organizer's sidebar on a free plan.
- Added List, Cards and Categories views to the organizer home, with List as the default.
- The account dropdown filters the List and Cards views.
- Added Sort by to folder pages and to the List and Cards views.
- Folder pages use the home's search bar, which searches the open folder.
- Fixed View offline missing on another account's chats in a folder.
- Added Check for updates to the footer.

**Folders panel and popup**

- Added the sync icon to the popup, orange while new or changed chats are waiting.
- Clicking the sync icon with nothing waiting offers a forced resync.
- The organize steps stay collapsed or shown as last chosen.
- The popup's organize steps are above the search and categories.
- Removed the × from the Folders panel.
- Clicking Folders again closes the Folders panel.
- The Folders row is highlighted while the Folders panel is open.
- Moved the popup's sync icon next to the Folders title.
- The popup and the Folders panel use a softer orange.
- The folder access banner's button is light red.
- The popup, the Folders panel and the organizer show a notice when GitHub has a newer version.
- Added Check for updates to the popup and the Folders panel.

**Sync**

- Sync stores the start time of each chat.
- Fixed the sync not starting in a claude.ai tab opened before the extension was reloaded or added again.
- Folders are restored from the data folder after the extension is removed and added again.
- Fixed exports losing folder access after the folder was chosen in the popup.
- The first browser start after setup asks once for access on every visit.
- The sync result lists the chats behind each failure, as links.
- Failure reasons include Claude's own error message, such as the free plan's limit of 5 recently updated projects.
- Added automatic sync, hourly by default, with an interval of 15 minutes to 4 hours.
- Added Pause, Resume, Stop, Start and × to the sync's progress bar.
- Sync Now on the sync bar syncs on the page it is clicked on.
- A sync started with no claude.ai tab open opens a new chat page.

**Settings page**

- Added a sidebar with Main, Import/Export and Help.
- Added Help with setup steps and screenshots, shown after the extension is installed.
- Help has buttons for each step and shows which setup steps are done.
- Dialog buttons use the extension's orange, and Cancel is a light button.
- Added Automatic sync to Main.
- Added Import/Export with the settings file, the folder lists for Claude and Import from another account.
- The short request is the default for chats imported from another account, listed first.
- Added About with the version, links and attribution.
- Renamed Main to Settings.
- Added the section chips row and the footer.
- The sidebar has the organizer's collapse button, drag edge, width and row colors.
- Second buttons are gray with white text.
- Buttons, the open tab and the checkboxes use the extension's orange.
- The section chips filter the tab to one section, with All first.
- Settings lists Automatic sync first, then Data folder and Claude Folders Helper.
- Added a description of Claude Folders Helper and a GitHub releases button, and a Helper section in Help.
- Added an Organizer button next to the title.
- The settings page uses its own orange, and gray buttons are lighter on hover.
- Fixed the Donate icon's alignment on the About tab.

**Offline library**

- Chat rows show the date and time of the chat's last change.

## 1.5.0

**Organize**

- Added Organize in One Click to the Folders panel and the popup. Clicking Organize in the organizer runs it too.
- Fixed the false "organize request was not pasted" notice.
- Fixed the plural for 1 chat in the organize request and preview.
- Empty word and phrase lists are left out of the organize request.
- Organize in One Click is orange.
- Fixed the "Expected property name" and "Bad control character" errors when previewing Claude's organize answer.
- Organize in One Click reads Claude's answer from the chat's API.
- Organize in One Click sends the request as a chat.
- The organize request asks Claude to place every chat in a folder.

**Import from another account**

- Added the import dialog, with the account choice, the request style and the counts to import.
- Added Pause and Resume to the import.
- Added an optional pause after each batch of chats.
- Added Import from another account to the organizer.
- The Folders panel shows Import from another account whenever another account has chats.
- The popup and the organizer show the import's progress and result.

**Folders panel**

- The setup steps button shows the check-through-square icon, in the popup too.
- Clicking a folder opens its chats in a second pane with full titles.
- The ends of the folder list and the folder pane are visible above the sync and progress bars.

**Organizer**

- Searching also matches the text of exported chats.
- The sidebar is one scroll area.
- Category pills are a full-width row.
- The Import modal fits in the window.
- Fixed the #cf-run address shown when opening sidebar and account menu items.
- Removed the download of a run's exports as one file.
- The run result has square corners and closes on a click outside it.
- The sync result reports whether the offline library's data.js was written.
- Fixed the GitHub link.
- View Offline opens renamed chats and Cowork sessions.

**Popup**

- Added the Folders title back to the header.
- Fixed new chats missing from a sync's exports while the popup was open.
- Fixed folder and category names with HTML characters.

**Other**

- Category pills in the organizer and the popup show folder counts, with empty categories last.
- Replaced the browser's alerts, confirmations and prompts with designed dialogs.
- Light buttons on notices, dialogs, the popup and the sync bar are orange with white text.

## 1.4.0

**Sync**

- Sync in the popup, the organizer and the sync bar is one run in a claude.ai tab.
- The popup and the organizer show each sync's progress and result.
- Added a download of each sync's files to the organizer.
- Added Export folder to this login's folders in the organizer.
- Exporting a large Cowork session is faster, and its progress shows the event count.
- Fixed slow exports and "not found" errors when several logins share an organization.

**Accounts**

- Each Claude login has its own folders.
- Chats of another account are listed only under that account.
- Added importing another account's chats and Cowork sessions from the Folders panel into matching folders.
- Added the choice between a short request and a full reconstruction for imported chats to Options.

**Organizer**

- The sidebar shows Claude's sidebar items and account menu.
- The sidebar spans the full height and can be collapsed or resized.
- Added the account dropdown, Sync and Settings.
- Moved Clear to the Options page.
- The offline library shows new exports with no Build Library step.

**Folders panel**

- The square-check shows and hides the setup steps, and the gear opens Options.

**Popup**

- Rebuilt the header with Organizer, donate, analytics, setup steps and Options buttons.
- Added the last sync time and a Sync button.
- Removed the Sync dialog and Export All.
- Fixed the width, the category chevrons and the active category pill.
- Fixed the folder access banner appearing while access was granted.

**Ask Claude to Organize**

- Fixed the delay after clicking it.
- The request from the popup is pasted into the new chat.
- Fixed missing chat details after applying Claude's response in the popup.

**Other**

- Import runs can be stopped.
- Fixed popup and organizer changes that were not saved to the data file.
- Fixed a constant loop on the Chats and tasks page.
- Buttons, badges, modals and progress bars have solid colors.

## 1.3.15

**Accounts**

- Every organized chat records the account it belongs to.
- Each account's data file records the account's email and name.
- Added the account dropdown to the Folders panel, with each account's organizations under it.
- Removed the organization chips.
- All accounts shows the folders of every account in the data folder together.
- Chats stored without their organization get it at the next sync.

**Settings**

- Added a settings page for the data folder, accounts, the Folders panel's default view, Claude Folders Helper and the version.
- Added Settings buttons to the popup and the Folders panel.

## 1.3.14

**Show in folder**

- Added Claude Folders Helper for Windows, a program with its own setup.
- Removed the PowerShell helper.
- The file name link and Show in folder appear only with the helper installed.
- Without the helper, an exported chat shows Export, which writes over the same file.

**Updates**

- Fixed "Unknown action" errors after the browser restarted with newer extension files.

## 1.3.13

- Show in folder and Export Update appear sooner on chat and Cowork pages.

## 1.3.12

- Fixed Export Update for exports made before 1.3.11.

## 1.3.11

**Exports**

- The Saved notice stays open until closed, and its file name opens the file's folder in File Explorer.
- An exported chat or Cowork session shows Show in folder in place of Export.
- A chat or Cowork session with messages newer than its export shows Export Update. Export Update writes over the same file.
- Every sync exports the stored chats and Cowork sessions missing from the data folder.
- Added the Claude Folders helper for Windows for Show in folder.
- Fixed the organizer's single Download through the offscreen writer.

## 1.3.10

- Importing Cowork chats asks for data folder access when it is missing.
- Fixed folder requests made while the offscreen writer is starting.

## 1.3.9

**Cowork sessions**

- Cowork exports from another account can be imported as Cowork tasks.
- Imported Cowork tasks keep their original titles and are filed in an Imported Cowork chats folder.
- Exports of the account's own sessions and of tasks made by an earlier import are never offered for import.
- Removed the Share button from Cowork pages.

**Other**

- The import buttons use the gray of the Add to folder button.
- Fixed read errors in the organizer's offline view.

## 1.3.8

- Fixed shared-chat imports and Cowork copies on Claude's current new-chat page.

## 1.3.7

**Cowork sessions**

- Cowork sessions can be exported to markdown from their page.
- Syncing stores Cowork sessions in the folders and exports them with the chats.
- New Cowork sessions are counted in the sync bar.
- Cowork sessions can be shared through a chat copy.
- Cowork exports are named with the whole session id.
- Cowork rows in the folders panel have a Cowork label.

**Other**

- Organizing with Claude keeps each chat's organization, update time and import source.
- Export filenames in the offline viewer are built by the extension's own helpers.

## 1.3.6

- The orange import button appears above the shared chats in a project's Activity tab whenever others shared chats there.
- With every shared chat already imported, the button offers to import them again.
- Open claude.ai tabs are reloaded after an update.
- Fixed data syncs written through the offscreen writer.

## 1.3.5

**Exporting**

- Only the chats being exported are counted in export progress, after one check against the files on disk.
- Chats already on disk are marked exported in one storage write.
- Stored chats from organizations this login cannot read are counted separately and not fetched.

**Syncing**

- Syncing needs a writable data folder.
- The sync bar shows the folder state and an access button while access is missing.
- A sync requested without access is started once access is granted.

**Brave**

- In a browser without window.showDirectoryPicker, folder selection shows the reason, and Brave has an Open flag button for the file-system-access-api flag.

**Importing shared chats**

- An orange import button appears above the shared chats in a project's Activity tab when some are not imported yet.
- Removed the Import Shared Chats button from the Folders panel.
- The share page's Import button is orange.

**Accounts**

- Only the active account's data file is read from the data folder.
- A new account has empty folders when another account already has its own.

## 1.3.4

- Missing chats are counted as "not found on the account" in export and sync summaries.
- The boot log line shows the extension version.
- Reworded the access window note, the Import Shared Chats confirmation and the import failure reasons.

## 1.3.3

- The sync bar count is limited to chats outside every folder.

## 1.3.2

- Exports, syncs and organizer downloads are saved to the data folder while the access window is open.
- The access window shows each saved export.

## 1.3.1

- Imported chats have the shared chat's title.
- Imported chats missing from the folders are filed in their project folder on the next Import Shared Chats run.
- Notices are stacked in one column above the progress readout and the sync bar.
- The folder access notice shows the permission state.
- The access window is left open after access is granted.

## 1.3.0

**Exporting**

- Fixed Export on regular chats.
- Shared chats have an Export button.
- Export notices show the reason a file was not written.
- Exports made while the data folder needs permission are queued and written once access is granted.
- Clicking Grant access opens the folder access window.
- Folder access is checked before folder, popup, organizer and sync exports.
- Each chat in folder and popup exports is fetched from the organization that owns it.
- In organizer exports, files are written only for exported chats.
- Exports contain tool results, thinking, attachment names and only the branch shown on screen.

**Importing shared chats**

- Shared chats have an Import button for opening the transcript as a new chat in your account with a request to reconstruct it.
- Import Shared Chats in the Folders panel is for importing every chat shared with you in your projects.
- Imported chats are filed under Shared in a folder named for their project.
- Shared chats already imported are recognized, including imports made in another browser.

**Donations**

- Donate links and buttons go to https://plexpixel.com/donate.

**Updates**

- Opening the popup or the organizer applies extension files updated on disk.

**Internal**

- Every source file is under 30 KB and has a header and a notes file under `docs/notes/`.
- Added `node tools/check-project.js` for checking load lists, syntax, file sizes, headers and duplicate names.
- The markdown format, export filenames and folder access code are shared by every page.

## 1.2.0

Claude rebuilt its sidebar and chat header without the elements this extension anchored to, and the conversation list now comes from Claude's own web endpoint instead of the rendered page.

**Sidebar and chat pages**

- Cowork pages get the chat buttons. Only `/chat/<uuid>` counted as a conversation page, so `/cowork/<session id>` was skipped entirely, and a Cowork page has no `chat-header`, an empty actions group, and its own trailing slot to anchor to.
- Export is disabled on a Cowork page with the reason shown, because no endpoint returns a Cowork transcript.
- A stored Cowork session is counted as unavailable during an export pass instead of attempted and reported as a failure.
- Injecting the chat buttons clears every previous pair. It cleared only the first match, and since the export button carries both classes it was usually what got removed, so each pass left the folder button behind and added another beside it.
- The export button keeps its own colour. Its rules were duplicated into the runtime stylesheet, which lands later in the cascade at equal specificity, so it went grey moments after the page styled it green. `inject.css` is now the only place the chat buttons are styled.

- The Folders row renders in the Claude sidebar again.
- Row labels are read past the private-use icon glyph Claude embeds in the row text.
- The Export and Add to folder buttons render on chat pages, in the header's actions cluster next to Share.
- Chat titles are read from the header's title control.
- The account name, initial and team are read from the account row by its text.
- The flyout panel measures the sidebar element for its left edge.
- Retries for the sidebar row and the chat buttons are bounded.

**Importing**

- The conversation list is read from Claude's web endpoint, the same one the site and the exporter already use.
- A sync reads every organization on the login it can reach, not only the active one.
- Each chat records the organization it came from, and each organization keeps its own coverage watermark.
- A chat belonging to one of the other organizations on the login carries a short label in the folders panel, so it is not indistinguishable from a chat in the organization you are signed into.
- The folders panel has an account filter. Chips list each account with its chat count, selections persist per account, and folder counts, chat lists, paging and the analytics chart all follow the filter.
- Chat records carry the full timestamp the endpoint reports.
- A sync that already has contiguous history reads back one month past its watermark and stops, and requires three consecutive pages with nothing unimported before it does, so a gap in older history is still reached.
- Syncing runs from any Claude page and reuses the open Claude tab instead of opening a second one.
- The rendered page is read only when the endpoint is unreachable. That path covers about thirty rows, because Claude's list pins its scroll container at the bottom without loading more, so it now stops there and reports the count instead of scrolling indefinitely.
- Fixed the page-reading fallback treating the word "Folders" as a load-more control.

**Exporting**

- The export check reads the folder once per sync and matches on chat id, so a renamed chat is not written twice.
- Export failures report their reason instead of being counted as empty chats.
- A chat is fetched from the organization that owns it. Asking the active organization for another organization's chat answers 404, which is what stopped chats from the other accounts on the login from exporting.
- A chat stored before organizations were recorded is looked up across the readable organizations once, and the answer is reused. A 403 triggers the same lookup as a 404.
- A conversation still refused after that is re-requested with a plainer query, dropping tool rendering and then rendering mode. All three shapes return the same messages, so this recovers a transcript instead of losing one.
- A refusal names the organization it was refused by, so the reason identifies where to look.
- Chats with no messages are reported on their own line and not repeated in the reason tally.
- A stored chat missing from the account is recorded once and reported in the sync's result.
- The sync summary lists each organization and its conversation count, because Claude's own list page shows only the active organization.
- The sync summary reports the account total, the failure reasons, and any chats that could not be written to disk.

**Storage**

- Each signed-in account has its own `data.<account>.json` in a shared data folder.

**Monitor**

- The sync bar appears for a single new chat, down from thirty, and reads "1 new chat detected" when there is one.
- The monitor logs how many chat links it scanned, how many are already stored, and how many are waiting to import, and logs when the bar is held back because a chat is open.

**Progress readout**

- Fixed the sync readout blurring while counting.

**Internal**

- The content script ships as parts under `content/`, each under 30 KB.
- The organizer footer reports the running version.
- Removed the duplicate monitor functions.

## 1.1.2

- The Folders row keeps Claude's icon box and label layout, and hides its label when the sidebar collapses.
- The flyout panel opens flush against the sidebar edge whether the sidebar is expanded or collapsed.

## 1.1.1

- Disk writes run in the offscreen document instead of the popup.

## 1.1.0

- The sidebar entry renders its icon and full label.
- Sync auto-scrolls the recents list.
- Re-syncing refreshes an existing chat in place and adds only new ones.
- Re-organizing reuses folders by name, keeps chats already filed, and reassigns only where the new rules match.
- A one-click Build Library button in the Organizer embeds each exported chat into `data.js`.
- Library files refresh on every save.
- The active organization id is re-read on each export.

## 1.0.x

- Initial release: folder organization, markdown export, offline viewing, passive chat monitor, analytics and local storage.
