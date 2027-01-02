# Privacy Policy for Zhihu-md

**Last Updated: December 22, 2026**

Zhihu-md ("we", "us", or "our") is a browser extension for exporting Zhihu content into Markdown files. This policy explains what the extension can access, how data is processed, and what is stored locally.

## 1. What the extension accesses

We do **not** operate a backend service for this extension. The extension reads Zhihu page content, processes it only locally in your browser, and does not upload it to the developer or any third party.

The extension only processes:

- The content in the current Zhihu page
- On a question page, later answers requested from Zhihu's own question feed API in your current login session
- On an answer page, that answer's record from Zhihu's own answer API when the page does not contain it
- Your extension settings stored in browser storage
- Temporary image responses fetched directly by your browser when you enable local image packaging

These Zhihu API requests go only to Zhihu's own domains (`*.zhihu.com`, normally `www.zhihu.com`), carry your existing Zhihu login cookies (the same as the page itself), and fetch answers that are not yet shown on the page. The responses are processed only in your browser and are not sent anywhere else.

## 2. How Data Is Used

The extension uses page data only to:

- Detect the current supported Zhihu page type
- Read the article, answer, question list, feed items, or hot list items needed for the export you start
- Request additional Zhihu answer records from `*.zhihu.com` when the current page does not already contain them
- Convert that HTML into Markdown
- Save the generated Markdown and its images to the folder you chose, or download them as a file or ZIP
- Show the content in the preview page when you open it; your browser loads its images from Zhihu. The preview saves nothing itself; for a collection or column, the items already fetched stay in this browser while an export of it is paused (see below)
- Copy the generated Markdown to your device clipboard when you choose Copy
- Copy your question and the Markdown to your device clipboard, and open the AI site you selected in a new tab, when you choose a question under Ask an AI. The extension sends nothing to that site and puts none of the text in its address; your choice of site is stored on this device. To offer asking about several posts at once, the popup reads the titles and authors of the Zhihu posts open in the same window; it reads their text only after you tick that box and choose a question

All of this processing happens locally in your browser.

## 3. Permissions We Request

The current extension manifest requests only these permissions:

- `activeTab`: Access the currently active Zhihu tab so the extension can read the visible page content you choose to export
- `clipboardWrite`: Write the Markdown you asked to copy onto your device clipboard
- `contextMenus`: Add right-click menu items (export page, copy page, copy selection, open and export a Zhihu link)
- `downloads`: Save generated Markdown files or ZIP packages to your device, and show a saved file in its folder when you ask
- `offscreen` (Chrome / Edge): Open a hidden local extension page to trigger Blob downloads with their intended filenames so other extensions cannot reset exported filenames to `download.md` / `下载.md`
- `storage`: Save extension settings such as floating button visibility, answer count limit, image download preference, image folder name, the floating button position, the recent exports list, and which collection and column items were already exported

The extension also declares host access for:

- `*://*.zhihu.com/*`: run the content script on Zhihu pages and request Zhihu answer data
- `https://*.zhimg.com/*`: download images from Zhihu's image CDN, only when images are saved locally and you start an export

All of these permissions are required and granted once when you install or update the extension. The extension declares no optional permissions and never asks for confirmation or additional permissions while you use it. It does not request access to any other site.

## 4. Local Storage

The extension stores the following data through Chrome storage APIs:

- `showFloatingBall`, `themePreference`, `language` (`chrome.storage.sync`): floating button visibility, light/dark/system theme, and interface language
- `maxAnswerCount`, `minVoteCount`, `splitCollectionExport`, `includeComments`, `maxComments` (`chrome.storage.sync`): answer count limit (values above 1000 are treated as 1000; 0 means up to 1000), minimum upvote filter, per-item split export toggle, and comment export preferences
- `filenameTemplate`, `frontMatterStyle`, `customTags` (`chrome.storage.sync`): output filename pattern, standard/Obsidian YAML front matter preset, and custom tags
- `downloadImages`, `imageDir` (`chrome.storage.sync`): local image saving preference and image folder name (default `images`; only letters, numbers, `_`, `-` and `.` are kept)
- `obsidianVault`, `obsidianFolder` (`chrome.storage.sync`): optional Obsidian vault name and subfolder used only to construct local `obsidian://new` handoff links on your device
- `floatingBallPosition`, `localeMessages` (`chrome.storage.local`): on-page floating button position and cached UI locale dictionary
- `recentExports` (`chrome.storage.local`): the most recent exports shown in the popup, up to 20 entries. Each entry has only the title (at most 200 characters), whether the export succeeded, the time, and the browser's download number so the file can be shown in its folder. No page content or link is stored. When a 21st entry is added the oldest is dropped; exporting the same title again keeps only the newest entry. It stays in your browser until you clear the extension's data or remove the extension, and it never leaves your browser. Because these titles and times record which Zhihu pages you exported, the store listing declares this as web history (stored only locally, latest 20 entries).
- `given` (`chrome.storage.session`), what an AI chat was given about a page: the page's address and identifiers, the AI site, the number of the tab it was opened in, the time, and a fingerprint (a short number) of each part that was copied. Never the text or the question. It lets the next question go back to the same chat without repeating what was given. It is kept in the browser's memory (`chrome.storage.session`), not used after 6 hours, and gone when the browser closes.
- `unasked` (`chrome.storage.session`): a question you chose or typed that has not been asked yet, the address of the page, and which other open pages were to come along. It is kept in the browser's memory (`chrome.storage.session`) so you can go on after closing the popup, signing in or reloading the page. It is never written to disk by the extension, and is forgotten once asked, after 30 minutes, or when the browser closes.
- `incrementalSync` (`chrome.storage.sync`): whether the "New only" quick toggle is on
- `syncLedger` (`chrome.storage.local`): for each collection or column you export, its id and title, the links (or ids) of the items already exported, and the time of the last export, so that "New only" can skip them. It is recorded for every collection or column export, whether or not "New only" is on. Up to 10,000 items per collection or column, 50 collections or columns, and 100,000 items in total. No page content is stored. Like the recent exports list, it records which Zhihu content you exported; it never leaves your browser and stays until you clear the extension's data or remove the extension
- `syncLedgerPending` (`chrome.storage.local`): the same links for a download that has not finished yet; removed once the download completes or is cancelled

Settings in `chrome.storage.sync` are synced with your browser account when browser sync is turned on. That is the browser's own sync feature: it carries the settings marked `chrome.storage.sync` only, never page content, and is not sent to the developer. The other values stay on this device.

These values are used only to preserve your preferences and UI state. We do not transmit them to our own servers.

## 5. Image Download Mode

**Notes folder**: if you choose a folder in Settings, the browser gives the extension access to that folder only. The extension keeps the browser's reference to it in its own local storage (IndexedDB), writes the notes and images you save into it, and does not read your existing notes or send anything about the folder anywhere. "Turn off" in Settings removes the reference; the browser can also withdraw access at any time.

**Paused collection and column exports**: while a collection or column is being exported, the items read so far (title, author, link, text and image addresses) are kept in the extension's own local storage (IndexedDB) so the export can be paused and continued. They are deleted once the export is saved, or after 7 days. They never leave your device.

**Export progress and results** (page address, title, saved file name, error code; never the article text) are kept on your device for the 20 most recent pages, so the popup can show them after it is reopened.

If images are saved locally ("Save images locally"):

- The browser fetches image resources referenced by the Zhihu page so they can be saved next to the note or packed into a ZIP file
- Those requests are made directly from your browser runtime
- We do not receive, proxy, or store those image files on our own infrastructure

## 6. Data Transmission

We do **not** send exported text, page content, settings, or generated Markdown files to our own servers.

On the preview page, a reference that has no link of its own has one to Google Scholar. Nothing is sent until you click it; then your browser opens Google Scholar with the text of that reference as the search.

### Optional Local Agent / MCP Bridge (Loopback Only)

If you explicitly enable the optional **Agent / MCP & Direct Vault Save** bridge in Options, the extension opens a local WebSocket connection strictly to `ws://127.0.0.1:<port>` (default port `17389`) on your own device so a local MCP server ([`to-md-mcp`](https://github.com/Tendo33/to-md-mcp)) can receive exported Markdown or trigger exports for your local knowledge base.

- **Off by default**: nothing connects until you turn the bridge on in Options.
- **Loopback only**: traffic never leaves `127.0.0.1` and requires no additional browser permissions.
- **Local-only credentials**: the bridge settings and pairing token are stored only in `chrome.storage.local` (never synced) and can be cleared or disabled at any time.

The extension also does **not** include:

- analytics SDKs
- advertising SDKs
- remote logging
- third-party tracking code

## 7. Data Retention

The extension does not maintain cloud-side retention because it does not store your exported content on our servers.

Data remains:

- in your browser storage, if it is a saved setting, the recent exports list or the record of exported collection and column items, until you clear the extension's data or remove the extension
- on your local device, if it is a downloaded Markdown or ZIP file

## 8. Policy Updates

We may update this policy when permissions, storage behavior, or export behavior changes. When that happens, we will update the "Last Updated" date at the top of this file.

## 9. Contact

If you have questions about this policy, please open an issue in the project repository.
