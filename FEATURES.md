# Claude Folders Features

Every feature of Claude Folders, with screenshots. Installation and usage are in [README.md](README.md), and release notes in [CHANGELOG.md](CHANGELOG.md).

### Folder Management

![The organizer's folders, grouped by category](screens/organizer-categories.png)

- Create unlimited folders with custom names
- Assign folders to categories. Personal, Work, and Projects exist from the start, and categories are added and removed with the pencil button in the popup
- Move chats between folders with drag-and-drop or menu
- Search and filter folders by name or category
- Category pills show each category's folder count, with empty categories last
- View chat count and last activity per folder
- Clicking **Add to folder** at the top of a chat page files the chat in a folder, or in a new one with **Create & Add**

![Add to folder on a chat page](screens/chat-folder.png)

### Folders Sidebar Panel

![The sidebar panel in Claude](screens/sidebar.png)

- Clicking **Folders** in Claude's sidebar, or the folder button in the sidebar header, opens the panel beside it
- Clicking **Folders** again or clicking outside the panel closes it. The Folders row is highlighted while the panel is open
- The square-check's choice to show or collapse the organize steps is kept, in the panel and the popup
- At the top are **Organize in One Click** and the 2 steps, **Ask Claude to Organize** and **Apply Claude's Response**. The square-check button shows and hides them
- The account dropdown is under them, with **Import from another account** below it while another account has chats
- The popup has the same account dropdown above its search box. The choice is stored once per login and is the same in the popup, the Folders panel and the organizer, and an open one follows a change made in another
- Clicking a folder opens its chats in a second pane to the right of the panel, with full titles, 30 at a time with **Load more**
- Clicking the folder again, the pane's **×** or pressing Escape closes the pane
- One of the Folders and Groups panels is open at a time

### Sidebar Header Buttons
- A folder button and a layers button are placed as a pair between the Claude logo and Claude's Chat and Code switch, built like that switch
- Clicking either one opens or closes its panel, and the button is highlighted while its panel is open
- **Folders and Groups buttons in Claude's sidebar header** on the settings page is checked by default

### Groups Sidebar Panel

![The Groups panel with a group's pane](screens/groups.png)

- Clicking **Groups** in Claude's sidebar, or the layers button in the sidebar header, opens the panel beside it, with Claude's sidebar groups under **Chats** and **Cowork** and each group's number of chats
- Clicking a group lists its chats under it, 30 at a time with **Load more**, and clicking it again hides them. The caret right after the group's name points down while its chats are listed
- The pane button at the right edge of a group's row opens its chats and sessions in a pane to the right of the panel, 30 at a time with **Load more**, and clicking it again closes the pane
- A group's chats are listed in the order of Claude's sidebar
- Clicking **+** creates a group: a Cowork group on a Cowork page, and a chats group on any other page
- In the pane, clicking the pencil renames the group, clicking the trash can deletes it after a confirmation, and clicking a chat's **×** takes it out of the group. A deleted group's chats stay in Claude, ungrouped
- Every change made in the panel and its pane shows in Claude's sidebar with no reload
- Clicking the circular arrow reads the groups again
- Clicking the pane's **×** or anywhere outside the pane, or pressing Escape, closes the pane

### Claude Groups and Folders
- **Sync Claude groups with folders** in the Claude groups section of the settings page is checked by default
- Each group in Claude's sidebar has a folder of the same name in the **Claude groups** category
- A chat put in a group in Claude is placed in the group's folder, and is put back in its earlier folder when taken out of the group
- Moving a chat into or out of a group folder, renaming a group folder or deleting one changes the group in Claude the same way, through the next claude.ai tab in view, whose sidebar shows the change with no reload
- Deleting a group in Claude turns its folder into an ordinary folder with its chats
- **Organize with Claude** does not move the chats of group folders
- After unchecking the setting, the group folders are unchanged, and edits in Claude's groups and in the folders are separate

### Dragging Chats

![A chat dragged between 2 chats of a group](screens/groups-drag.png)

- Dragging a chat from Claude's sidebar or the Chats page onto a folder of the Folders panel, or that folder's open pane, puts it in that folder
- Dragging a chat from Claude's sidebar or the Chats page onto a group of the Groups panel, its expanded list or its open pane puts it in that group
- Releasing a drag anywhere leaves the open panel and pane open
- Holding a dragged chat on a closed group of the Groups panel for 0.7 seconds lists the group's chats
- Dropping a chat between 2 chats of a group's list or pane puts it at that place, shown by a gap during the drag. That order is saved in Claude's groups, and Claude's sidebar shows the chat in the group with no reload
- Dragging a chat of a group's list to another place in that list moves it there
- The image of a chat dragged from Claude's sidebar is drawn above the panels
- Dragging a chat from the Chats page onto a group's section in Claude's sidebar puts it in that group, and dragging one onto **Ungrouped** takes it out of its group. Dropping on **Pinned** does nothing
- Holding a dragged chat over the **Folders** or **Groups** row opens that panel
- On the Chats page, the open Folders or Groups panel and its pane move the chat list to their right

### Content Search
- Typing in the organizer's search box lists the chats whose title or export in `chats/` holds every part of the typed text. A part is the text between spaces, matched exactly where it appears, punctuation included: `6.0.0` finds `^16.0.0`, and `website-v6` finds `website-v6` only
- Text in double quotes is one part with its spaces, and matches where its words are next to each other with any spaces or line breaks between them, as in `"flutter pub get"`
- Letter case is ignored, and curly quotes and long dashes match the straight quotes and hyphen typed on a keyboard
- Title matches are listed before export matches, newest first in each, 50 at a time
- Each chat shows its folder, its **First message** and **Last message** dates, and its account while the account dropdown shows more than one account
- A chat with an export shows an excerpt of the message holding the match, as plain text with the speaker named (Human or Claude). The export's header is left out, and a chat matched by its title only shows the opening of its first message. Every match in the excerpt is highlighted. JSON values in an export are shown with their escape codes read, and Windows paths as written
- Clicking a chat's title or **View export** opens its export in a new tab, from the first drawing of the list. The export's page names its file in `chats/`
- **Show in folder** opens File Explorer at the chat's export while Claude Folders Helper finds the data folder, on the chat list and on the export's page
- **View chat** is on every listed chat and opens it on claude.ai. Another account's chat opens in a browser signed in to that account, named on the row
- A chat of the account signed in with no export has **Download**, which exports it to `chats/`. The row then shows **View export**
- In the offline library, **Open .md file** opens the export file itself
- The folder grid also shows the folders holding the listed chats
- On the first search, the words of every export are indexed in the browser, with the progress in the search status. Later searches index only new and changed exports
- A search with quoted text that has spaces reads the exports holding its words, with the count in the status
- **All**, **Titles** and **Content** at the top right of the chat list choose the chats listed: every match, title matches or export matches. **All** is chosen when the page opens
- The caret right of them collapses and expands the chat list
- A bar under the heading shows the search's progress while the exports are read, with the count of files in the status
- **Sort by** orders the chat list: **Best match** (title matches first, then the newest), **Name**, **Last message**, **First message** or **Export date**. The button beside it switches between **Asc** and **Desc**. Chats with no value for the sort are listed last
- The date the list is sorted on is bold on each chat, with its time. A chat with no date for it says "not recorded"
- **First message** needs the time each chat started. The first sync after 1.6.0 reads the whole conversation list once to record it for chats stored earlier
- The account dropdown limits the listed chats to the accounts it shows. The search reads every account's exports
- Another account's chat with no export has **View chat** only. Its export needs that account signed in on claude.ai

### Organizer Views

![The organizer's Cards view](screens/organizer-cards.png)

- **Categories**, **Cards** and **List** above the home page choose its view. **Categories** is shown until another view is chosen
- **List** and **Cards** show every chat of the folders the account dropdown shows, with each chat's folder, 100 at a time with **Show more**. The search box narrows them to the chats whose title or folder name holds every part of the search text
- **Categories** shows the category pills, the category filter and the folder cards
- **Sort by** orders the chats of **List**, **Cards** and a folder's page: **Name**, **Last message**, **First message** or **Export date**, with **Asc** and **Desc**
- A folder's page has the same search bar as the home, searching that folder's chats
- **View offline** appears on every chat whose export is in the data folder's `chats` folder, another account's chats included

### Update Check
- The popup, the Folders panel and the organizer show a notice when the version on GitHub is newer than the one installed, with **Open GitHub** and **×**. **×** hides the notice until a later version is published
- The version is read from the extension's `manifest.json` on GitHub at most every 6 hours. Clicking **Check for updates** in the popup, the Folders panel or the organizer's footer reads it without the 6-hour wait

### Organizer Sidebar
- The organizer's sidebar has the rows and sections of Claude's sidebar as last read on claude.ai: the rows with their icons and badges, **Pinned** with each project's newest chats, Claude's groups, and **Ungrouped**
- Clicking a section's name opens or closes it, with the caret after the name. The choice is saved for the next visit, and a section with no choice is drawn as it was on claude.ai
- **Folders** shows every folder. **Groups** is shown when Claude's groups have folders, and clicking it shows the **Claude groups** category
- The account button has the initial in the circle color of Claude's account button, then the name and the team on one line. Clicking the apps button beside it opens claude.ai/downloads
- The collapse button is before the name, as in Claude's sidebar, in the organizer, the settings page, and the offline library

### Organizer Top Bar
- **Folders**, **Analytics**, **Sync**, **Organize**, **Export**, **Import**, **Settings** and **+ New folder** are at the top of every organizer page: the folder list, a folder and the analytics
- Clicking **Folders** shows the folder list
- **Analytics** is shown pressed while the analytics page is open. Clicking it there returns to the folder list, the same as **Back to Folders**

### Organizing with Claude
Claude sorts your chat titles into categories and folders. The request is automatically inserted and sent in a claude.ai tab, and Claude's answer is read from that page.

- Clicking **Organize in One Click** in the Folders panel or the popup, or **Organize** in the organizer, opens a new claude.ai tab and sends the request with your chat titles
- Once Claude's answer is finished, the preview of its categories and folders is shown in that tab. Clicking **Apply & Save** files the chats, and nothing is saved before that click
- After 10 minutes without a finished answer, a notice with **Read the answer now** is shown
- After a reload of the tab while Claude answers, the preview is shown when that chat's answer is finished
- In 2 steps: clicking **Ask Claude to Organize** opens a new claude.ai tab with the request in the message box, for sending by hand. Pasting Claude's JSON answer into **Apply Claude's Response**, then clicking **Preview Categories** and **Apply & Save**, files the chats

### Markdown Export
- Export individual chats or bulk export all conversations
- Full conversation content including all messages and responses
- Automatic filename generation: `{first 8 characters of the chat id}_{title}.md`, and `{session id}_{title}.md` for Cowork and Claude Code sessions
- Each message has its date and time under its **Human** or **Claude** heading, such as `*Oct 30, 2026, 9:22 AM CDT*`, in the time zone of the browser that wrote the export
- Pasted text is kept in the message where it was pasted, as a collapsed card with its size
- Each chat's files are saved in `chats/<export name>_files/`: `attachments/` (pasted and attached text), `artifacts/` (the last version of each artifact), `uploads/` (the person's images and files), `outputs/` (files Claude made or sent), `images/` (images Claude showed in tool results) and `files/` (other files on Claude's computer)
- The export links each saved image and file at the place it appeared in the chat. A file that stays on claude.ai, such as a Cowork file that is not an image, is named with that note
- Claude's thinking, tool calls, tool results and every other part of a chat are kept, each in a collapsed block
- The header's **Files** line counts the saved files, and **Export format** names the export's format
- Skip exports that are on disk and current (no duplicates)
- An export with no message timestamps, or older than the chat's newest change, is written again over its file by the next sync or folder export
- Exports stored in `/chats/` subfolder within your data directory

### Clean Up Exports
- **Clean up exports** on the settings page removes foul language and excess punctuation from exported chats
- **Clean new exports** cleans every chat as it is exported. Off by default
- **Words to remove**, **Replacement rules** and **Keep as written** are editable lists with one entry per line, each with **Save** and **Reset to default**
- `bitch*` also covers bitches and bitching. `*fuck*` also covers letters in front of the word
- `shit = stuff` is a replacement rule
- Link targets and web addresses stay as written
- **Shorten !!!! and ???? to one mark**, **Convert all caps to sentence case** and **Remove repeated lines** are on by default. Sentence case and repeated lines apply to your own messages
- **Remove file contents and command results** shrinks exports with many tool calls. The name of each tool call stays
- **Clean existing exports** cleans all files in `chats/`, with **Pause**, **Resume** and **Stop**. A run cut off by closing the browser continues when the browser opens again. The **Saved** line in a cleaned file's header has the original export time

### Shared Chats
- Shared chats (`claude.ai/share/...`) show **Export** and **Import** at the top right
- Clicking **Export** saves the shared transcript to `chats/` in your data folder
- Clicking **Import** exports the transcript, starts a new chat with the file attached, and asks Claude to reconstruct the conversation
- In a project's **Activity** tab, a button appears above the chats others shared. It reads **Import N shared chats** when some are not imported yet, and clicking it imports them one at a time after a confirmation showing the count. With all of them imported it reads **Import shared chats** and offers to import them again
- Imported chats are filed under the **Shared** category in a folder named for their project
- Chats already imported are skipped, including imports made in another browser

### Cowork Sessions
- Cowork sessions (`claude.ai/cowork/...`) show **Export** and **Add to folder** beside the session title
- Clicking **Export** saves the whole session to `chats/`: your messages, Claude's replies, tool calls and tool results
- Syncing stores Cowork sessions in the folders beside your chats and exports the new ones. Their rows in the folders panel have a **Cowork** label

### Claude Code Sessions
- Claude Code sessions on the web (`claude.ai/code/session_...`) show **Export** and **Add to folder** beside the session title
- Syncing stores them in the folders beside your chats and exports the new ones. Their rows in the folders panel have a **Claude Code** label
- An export has each message with its date and time, and the session's `claude.ai/code` link. Thinking with text is a collapsed **Thinking** section, and the session's setup and status events are left out
- Claude Code and Cowork are read through the same session list. A session without the Cowork tag is a Claude Code session
- From another account, a Claude Code session's export is imported as a Cowork task, the same as a Cowork session's

### Moving Cowork Sessions to Another Account
- Export the sessions in the first account with **Export** or a sync
- In the other account, **Import from another account** in the Folders panel imports them as Cowork tasks (below)

### Importing Another Account's Chats
- Choose the same data folder in both accounts. Syncing the first account exports its chats to `chats/`
- In the second account, click **Import from another account** under the account dropdown in the Folders panel, or beside the account dropdown in the organizer. Clicking the organizer's button opens the dialog in a new claude.ai tab, and the import is run in that tab
- The dialog has the account to import from (**All other accounts** is the first choice with 2 or more), the account to import into, and the number of chats and Cowork tasks to import, with the ones skipped as imported before or with no export
- Clicking the **To import** line opens a list of the account's chats at the right, with a search field, **Check all**, **Uncheck all** and **Default**. New chats are checked, and chats already imported are unchecked. Checking a chat imports it, again if it was imported before, and unchecking it skips it
- An exported chat that no account has synced yet is listed too, marked **Exported, not synced yet**
- Each row has a **Chat** and **Cowork** switch, set to the chat's own kind. Changing it starts the chat as the other kind
- **Request sent with each chat**: **Short** (Claude replies with one line), chosen until it is changed, or **Reconstruct** (Claude replies with a summary of the chat). The choice is saved to the settings page
- The text of the chosen request is in a box under it and can be edited before importing. `{title}` is the chat's title, and `{files}` is a sentence about its attached files
- **Attach each chat's saved images and files** is checked for **Reconstruct** and unchecked for **Short**. Images are attached first, then artifacts and other files, up to 19 files, with any more in one zip. Each attached file is named after its path in the chat's files folder, such as `uploads-image.png`
- **Recreate groups** makes the other account's sidebar groups in this account and places its imported chats in them, including chats imported earlier. A group with the same name is used as it is, and a chat already in a group stays there
- **Model** and **Effort** list the choices of Claude's own model menu, for every chat of the import. **As selected in Claude** uses the ones selected there
- **Chats running at the same time** is 3 by default, from 1 to 25. The next chat is started while the replies of the earlier ones are running
- **Pause after each batch of 25 chats** is unchecked, and the import is run to the end with no pause. Checking it pauses the import after each batch, with the batch size from 1 to 500
- Clicking **Import N** starts the import. Each chat is started as a new chat with its export attached, and each Cowork session as a Cowork task
- The progress bar is at the top of the page. Clicking **Pause** starts no further chat until **Resume** is clicked, and clicking **Stop** ends the import once the started chats are finished. The import also pauses when the message box has your own unsent message, or when the chosen model can't be selected
- Clicking **×** hides the bar while the import keeps running. **Import from another account** in the Folders panel shows it again
- The popup and the organizer show the import's progress and result
- Each import is filed in this account's folder with the same name and category, or in a new folder of that name
- Clicking **Import from another account** again skips the chats already imported. A chat whose copy was deleted in Claude is imported again, and checking **Import the N chats imported before again** imports all of them again

### Accounts
- Each Claude login has its own folders and its own data file, `data.<account>.json`, in the data folder
- Every organized chat records the account it belongs to, and each account's data file records the account's email and name
- With chats from more than one account, or more than one organization, the Folders panel and the organizer have an account dropdown: **All accounts**, then each account by email with its chat count, and under an account with more than one organization, each organization
- **All accounts** shows the folders of every account in the data folder together, merged by folder name. Chats of another account show its email and open in a browser signed in to that account
- Each signed-in login has its own dropdown choice. The settings page sets what a login without a choice shows
- After a sync, chats held in another account's data are listed only under that account
- A sync gives chats stored without their organization the organization they belong to

### Automatic Sync
- On every 1 hour after install. **Sync automatically** in the Automatic sync section of the settings page's Settings tab turns it off and on
- **Hide the new chats notice on claude.ai while automatic sync is on** is checked by default
- **Every** sets the interval: 15 minutes, 30 minutes, 1 hour, 2 hours or 4 hours
- Each sync runs in an open claude.ai tab with a writable data folder. A turn with no claude.ai tab open is skipped, and no tab is opened for it
- No folder prompt and no result window appear for an automatic sync. A notice appears on claude.ai when it added, exported or updated chats
- The section shows the time and result of the last automatic sync

### Popup Sync Icon

![The popup](screens/popup.png)

- The half ring between the Folders title and the Organizer button in the popup is orange while chats are waiting: new chats, chats with a newer message than their export, Cowork and Claude Code sessions with activity after their export, or exports in an older or unrecorded format. It has the other icons' color when nothing is waiting
- Clicking it while orange starts a sync. Clicking it with nothing waiting opens **Everything is up to date** with **Force resync**, which reads the whole conversation list and writes every export again over the same files

### Sync Progress Bar
- During a sync, the bar on claude.ai has **Pause** and **Stop**. Both take effect before the next chat is exported
- A paused sync shows **Resume** and **Stop**. After **Stop**, the bar shows the counts so far with **Start** for a new sync
- Clicking **×** hides the bar. The sync is still running, and the popup and the organizer show its progress
- The sync runs in its claude.ai tab. Closing or reloading the tab ends it, and the next sync exports the chats not yet exported

### Data Folder Setup

- After install, the popup opens on its setup screen. **Choose data folder** opens the folder picker in the popup, as step 1 of 2
- The Claude Folders pages are closed for the pick and opened again after step 2
- Step 2 is the Allow on every visit page. Its button shows Chrome's prompt, and with **Allow on every visit** chosen there, chats are saved with every Claude Folders page closed and after every restart
- While the data folder's access has ended, the popup shows a notice. Its button shows Chrome's prompt on the Allow on every visit page, with no click on that page
- After **Don't allow**, Chrome's next prompt has **Allow** and **Don't Allow** only, also after a restart, and the buttons are **Allow access**. After its **Allow**, the Claude Folders pages are closed and the Allow on every visit page is opened again
- An update of the extension opens the Allow on every visit page when the data folder's access has ended

### Settings Page

![The settings page](screens/settings.png)

- Opened from the browser's Extension options, the gear button in the popup and the Folders panel, or **Settings** in the organizer
- A sidebar on the left has **Settings**, **Import/Export**, **Log**, **Help** and **About**, with the organizer's collapse button, drag edge and row colors. The page opens on **Help** once after the extension is installed, and on **Settings** after that
- A row of chips above the first section filters the open tab: **All** shows every section and is chosen when a tab opens, and a section's chip shows that section alone. The row scrolls left and right when it is wider than the page
- **Organizer** at the right of the title opens the organizer
- The footer has the version, **GitHub** and **Donate**, as in the organizer
- **About**: what Claude Folders is, **Donate**, the version section and the attribution with the GitHub link
- **Import/Export**: **Export settings** and **Import settings** for `claude-folders-settings.json`, **Export chat list** and **Import organized folders** for Claude's organizing, and the **Import from another account** section with **Open import dialog**
- **Log**: syncs, exports, imports, folder changes, folder access and settings changes since the extension was installed, newest first, with **Clear log**. **Per page** shows 20, 50, 100, 250, 1,000 or all entries, with **Newest**, **Newer**, **Older** and **Oldest** under the list, and the last 50,000 entries are kept. The chips above the log show each kind of entry with its count (Sync, Auto sync, Exports, Imports, Folders, Folder access, Colors, Accounts, Organizer, Extension), and checking one or more shows only those kinds
- **Help**: the setup steps and the main features, with dark screenshots, buttons that do each step from the page, and a line under each setup step showing whether it is done
- The **Settings** tab starts with **Data folder**, then **Claude groups**, **Automatic sync**, **Button color** and **Claude Folders Helper**
- **Button color**: the color of the orange buttons on claude.ai and in the popup, chosen from six preset circles (the default orange first) or the **Custom color** square on the line under them, with a sample button and **Reset**. Every other orange of the extension is a CSS relative color of the chosen one, with the OKLCH lightness offset it has from the default orange and the chosen color's hue (`lib/color-variants.css`). **Apply to the organizer**, unchecked until checked, lets the organizer and its chat view follow the color too. Hovering a button shows a lighter shade of the chosen color, and open claude.ai tabs and popups change as soon as it is saved
- **Data folder**: the folder and whether the folder writer can save into it, with the buttons that state needs. Without a folder, the section names the popup's 2 setup steps. **Choose folder** is the main button for a folder Chrome did not answer for, **Allow on every visit** appears for a folder without access (**Allow access** after a Don't allow in Chrome's prompt), and **Choose another folder** appears with a chosen folder. After a pick there, the Allow on every visit page opens. The claude.ai folder notices open this section
- **Claude groups**: **Sync Claude groups with folders**, checked by default
- **Accounts**: each account with its chats, folders and organizations, and every account data file in the data folder
- **Folders panel**: whether a login opens on its own folders or on all accounts
- **Import from another account**, on the Import/Export tab: the request sent with each imported chat, a short request or a full reconstruction. A choice made in the import dialog is saved here
- **Claude Folders Helper**: what the helper does, **GitHub releases** for its download, and whether it is installed and finds the data folder, with **Check again**
- **Clear folder data**: clicking **Clear folders** and confirming empties this login's folders. Other accounts' data files are left as they are

![Button color with a chosen color](screens/settings-color.png)

![The organizer with the chosen button color applied](screens/organizer-color.png)

### Saved Files and Show in Folder
- During an export, the button shows the progress. The export continues while another chat is open in the same tab
- After a single export, the Saved notice closes after 6 seconds, or with its **×**. It stays open while the pointer is over it, and in a background tab until the tab is opened
- An exported chat, Cowork session or Claude Code session with messages newer than its export, or with an export that has no message timestamps, shows **Export Update**, which writes over the same file, and hovering over it explains this
- Every sync exports the stored chats, Cowork sessions and Claude Code sessions missing from the data folder, and writes the outdated exports again over their files
- An export file written in another browser, or with no record in this one, counts as current when it has message timestamps and was written after the chat's last activity
- Chrome extensions cannot open File Explorer. On Windows, the Claude Folders Helper does it. Its setup is a separate download on the [GitHub releases page](https://github.com/lso2/claude-folders/releases). With the helper installed, the file name in the Saved notice is underlined and an exported, current chat shows **Show in folder**. Clicking either opens File Explorer with the file selected
- Without the helper, the Saved notice shows the file name as plain text, and an exported, current chat shows **Export**, which writes over the same file

### Offline Viewing

![The offline library](screens/library.png)

- Click **View Offline** to read any exported chat. It opens inside the organizer, or inside the library when clicked there, and reloading the page shows the same chat
- While a chat is open, the sidebar has 2 tabs. **Outline** lists the chat's messages and Claude's titles with a filter box, and clicking an entry scrolls to it. **Chats** lists the other chats in the chat's folders and groups, then recent chats
- Each exported chat has a chat page beside its markdown file in the `chats` folder, for example `a1b2c3d4_Chat_Title_Here.html`. Double-clicking it opens the chat in a browser in the same view, without the organizer or the extension. Its **Library** button opens the library at that chat
- The markdown file opens in any markdown viewer, with its images and files from the chat's `_files` folder
- The chat is shown as an HTML chat: each message is a section with its role, date and time, and clicking its header collapses or expands it
- Claude's process (thinking, tool calls and their results) is grouped into collapsed sections, with a summary such as "Thinking, 3 tool calls"
- Code blocks start collapsed, with their language, line count and **Copy**
- Pasted text is a collapsed card at the place it was pasted
- Images show in the chat. Clicking one opens a viewer with zoom in, zoom out, fit, mouse wheel zoom, drag to move, and the previous and next image of the chat
- A **Files** section lists every file saved with the chat. Text files open in a new tab, and other files download
- **Expand all**, **Collapse all** and **Default view** are in the Views group beside the chat's title
- Works completely offline after export
- The library page, `index.html` in the data folder, shows each chat's text from `chats/`. Opened from disk, the page needs the data folder chosen once (**Choose folder**) and reading allowed on later visits (**Allow reading**)
- New exports appear in the library with no rebuild step
- The library's page and files in the data folder are written again on every save and after the extension is updated or reloaded
- The library has the organizer's views and controls: **Categories**, **Cards** and **List**, **Filter categories**, the category pills with their counts, **Sort by** with **Asc** and **Desc**, folder pages with their **Activity** tab, the search of titles and exported text with **All**, **Titles** and **Content**, **Analytics**, and the sidebar's collapse button and drag edge
- The library's account dropdown lists the login of data.js and every account data file in the data folder once reading the folder is allowed, and opens on **All accounts**
- Sync, Organize, Export, Import, Settings, New folder and Import from another account need the extension and are in the organizer only

### Passive Chat Monitor
- Automatically detects new conversations, Cowork sessions and Claude Code sessions in the sidebar
- Shows a sync bar as soon as a new chat is available, with **Sync Now** and, when the data folder cannot be saved into, the reason
- The sync bar is hidden while automatic sync is on, until **Hide the new chats notice on claude.ai while automatic sync is on** is unchecked
- One-click sync to import all new chats
- Importing skips chats already in folders

### Chat Dates in the Organizer
- Chat rows show the date and time of the chat's last change, such as `Oct 30, 2026, 9:22 AM CDT`

### Analytics Dashboard

![Analytics in the organizer](screens/organizer-analytics.png)

- Donut chart showing category distribution
- Total chats, folders, and categories overview
- Breakdown of folders by category
