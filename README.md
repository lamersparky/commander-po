# Commander Po 1.2.9


<img width="461" height="586" alt="Screenshot_20261217_003605" src="https://github.com/user-attachments/assets/98ae4543-c045-4774-bce1-f743ac616e19" />


## Version 1.2.9 overview

Version 1.2.9 fixes the dock layout and moves active-tab lookup and ChatGPT message delivery into the privileged background context. It also repairs Unpin from the embedded dock and retains the verified submission and Mozilla consent model.

## What changed in 1.2.5
- Uses the same actual ChatGPT Send-button click path as the working LamerTermGPT 0.2.0 extension.
- Uses ChatGPT's visible native Send control; does not rely on `form.requestSubmit()`.
- Confirms submission by observing the composer clear; otherwise retains the report and shows an actionable error.
- Preserves existing drafts and prevents automatic retries that could create duplicate reports.

## What changed in 1.2.4
- Added composer-clear confirmation and safer failure reporting.

## What changed in 1.2.3


- Fixed Send sequencing: insert the report into an empty composer first, then wait for ChatGPT to render its Send control.
- If the Send control does not appear or is disabled, retain the report in the composer for manual submission.

## What changed in 1.2.2

- Added an explicit **Send** action to each saved execution result. It formats the persisted Bash execution report and submits it to the active ChatGPT tab.
- Protects existing ChatGPT drafts; the report is not inserted or sent if the composer already contains text.
- Shows Sending, Sent, and Send failed states. Copy output and saved execution records remain independent and unchanged.

## Baseline: Commander Po 1.2.0

### What changed in 1.2.0

- Replaced the flat command-card stack with individually expandable command-tree rows.
- Added compact first-line previews and Expand all / Collapse all controls.
- Execute now runs immediately on click, without a second confirmation dialog.
- Kept the Clear all confirmation and the existing local native-helper execution boundary.


**Commander Po** is a Firefox extension for ChatGPT that collects likely shell commands into a toolbar popup. It adds an explicit, user-approved execution path through a local native helper and keeps execution output available for copying.

## What changed in 1.1.7

- Detects the actual fenced code-block widget (`pre`) rather than treating every text mutation as a new command.
- Waits until the code block exposes its own **Copy code** control, then checks that its contents have stopped changing before accepting it as sealed.
- Watches text-node (`characterData`) mutations as well as inserted nodes, which catches React's in-place streaming updates.
- Uses visible generation controls only as an additional wait signal; a hidden/stale stop button can no longer block all scanning.
- Processes each sealed block once and only collects assistant-authored blocks.
- Detection is currently focused on fenced code blocks; inline-code capture is disabled to keep this completion path deterministic.

## What changed in 1.1.1

- Fixed a false positive where the standalone word `for` could be detected as a command. Unlabeled shell compound commands now require recognizable opening syntax and a matching terminator (for example, a complete `for ...; do ...; done` loop).

## Changes retained from 1.1.0

- Uses the supplied neon Commander Po wolf-and-flower mascot artwork consistently for the toolbar, popup, extension icon sizes, and master mascot asset.
- Added a **Copy output** button to every execution-result panel. It copies stdout, stderr, timeout notices, and truncation notices as displayed.
- Persisted the latest execution result with its queued command, so the output and Copy output button remain available after closing and reopening the popup.
- Added a one-time content-scanner guard, content-level fingerprints, and full-queue duplicate checks.
- Removed ordinary paragraph/list scanning. Commander reads fenced code blocks only, avoiding accidental capture of explanatory prose.
- Recognizes common shell compound-command openers such as `{`, `(`, `if`, `for`, and `while` in unlabeled code blocks.
- Removed the unsupported `background.persistent` key from the Manifest V3 manifest.

## What it does

- Watches `chatgpt.com` and `chat.openai.com` conversations in normal browsing windows; Private Browsing is disabled.
- Detects fenced shell code blocks after the block's Copy code control is present and its contents are stable.
- Stores the most recent 100 detections in Firefox extension-local storage.
- Groups detected commands into a compact, collapsible tree. Each command has its own expandable row, with a one-line preview while collapsed.
- Provides **Expand all** / **Collapse all** controls for larger queues.
- Shows the complete command with **Execute locally**, **Copy command**, and **Dismiss** actions inside its expanded row.
- Runs only after the user clicks **Execute locally** and grants Firefox the optional `websiteContent` data permission. It runs through the separate local Bash helper; there is no second command confirmation dialog.
- Captures stdout, stderr, exit status, and elapsed time after execution.
- Keeps the latest result in the command record and provides **Copy output** and an explicit **Send report to ChatGPT** action to submit the saved report.
- Pins the command desk to the right side of the ChatGPT page. The dock preference persists between page loads. On wide pages it reduces the body's actual layout width with a right-side margin and constrains the app root; on narrow windows it uses an overlay layout.
- Provides a message composer inside Commander Po. **Send to ChatGPT** uses the privileged background relay to reach the ChatGPT content script, activates ChatGPT's visible Send control, and waits for a new matching user message before reporting success. The embedded dock never calls `browser.tabs` directly.
- Displays developer details for Steven Christopher Lamer, the Let There Be Source project page, contact email, and privacy policy.

Detection is heuristic. Inspect the full command before running it.

## Linux / Firefox installation

### 1. Install the native helper

Extract this project, open a terminal in its `native-host` directory, and run:

```bash
./install.sh
```

The installer copies the Python helper to `~/.local/lib/commander-po/` and registers its native-messaging manifest in `~/.mozilla/native-messaging-hosts/`.

### 2. Load the Firefox extension

1. Open `about:debugging#/runtime/this-firefox` in Firefox.
2. Click **Load Temporary Add-on…**.
3. Select this project's `manifest.json` file.
4. Reload any open ChatGPT tab.
5. Pin the Commander Po toolbar icon if desired, then click it to view detected commands.

Firefox's temporary add-on loader is intended for development/testing; a temporary add-on is removed when Firefox restarts. For persistent distribution, the extension package must be signed by Mozilla (for example, through AMO distribution).

### 3. Verify the helper

Open the Commander Po popup. Its status line should say **Local command helper connected**. If it says the helper is not installed, rerun `native-host/install.sh`, fully restart Firefox, and try again.

### 4. Pin the right-side dock and send messages

On a ChatGPT conversation, open Commander Po's toolbar popup and select **Pin right**. The command desk opens as a persistent right-hand panel. On wide windows it reserves 440 px from the ChatGPT page's content area; on windows narrower than 1160 px it behaves as an overlay so the conversation remains usable. Select **Unpin dock** to remove it. The dock preference is stored in Firefox extension-local storage, and the dock iframe asks the background script to perform pin/unpin operations.

Use the **Send a message to ChatGPT** composer to submit a message. The first message send may prompt for Firefox's optional **personal communications** data permission. If granted, Commander Po inserts the message into ChatGPT's composer, activates ChatGPT's visible **Send** control, and waits for the matching new user message to appear. Commander Po does not treat merely filling or clearing the composer as success. The ChatGPT composer must be empty before a send; an existing unsent draft is preserved and blocks the operation.

The saved execution result's **Send report to ChatGPT** button uses the same verified ChatGPT Send path to deliver the full execution report, not merely paste it into the composer. It requests Firefox's optional `personalCommunications` data permission on that explicit click. The **Execute locally** button separately requests the optional `websiteContent` permission before passing the selected code to the local native helper.

## Execution model and safety

- No command runs merely because it appears in ChatGPT. Clicking that command's **Execute locally** button and granting the optional Firefox `websiteContent` data permission is the explicit approval.
- Review the command preview and expand the row to inspect the full command before clicking **Execute locally**. Commands run as the currently logged-in Linux user through `/bin/bash -lc`, with the home directory as the starting directory. They are not run as root automatically. A command may itself access the network, files, or other system resources according to its contents and your privileges.
- Each execution has a 60-second timeout. Captured output is truncated after 32,000 characters per stream.
- The native helper provides no interactive terminal (TTY) and closes standard input. Commands that require interactive input should be run manually in a terminal instead.
- Treat detected commands as untrusted until reviewed. ChatGPT output can contain destructive operations. Commander Po does not silently approve or auto-run commands.

## Uninstall

Run `native-host/uninstall.sh` to remove the native helper and Firefox native-messaging manifest. Then remove Commander Po from Firefox's `about:addons` page or the temporary add-on panel in `about:debugging`.

## Project structure

```text
commander-po/
├── manifest.json
├── background.js
├── content.js
├── popup.html
├── popup.css
├── popup.js
├── about.html
├── about.css
├── privacy.html
├── PRIVACY.md
├── BUILD-REPORT-1.2.9.md
├── BUILD-REPORT-1.2.8.md
├── LICENSE.txt
├── assets/
├── icons/
├── AMO-REVIEW-NOTES.md
├── CHANGELOG.md
├── tests/
│   ├── content-scanner-smoke.cjs
│   ├── send-result-smoke.cjs
│   ├── popup-tree-smoke.cjs
│   ├── dock-smoke.cjs
│   └── manifest-mozilla-smoke.cjs
└── native-host/
    ├── commander_po_host.py
    ├── install.sh
    └── uninstall.sh
```

## Technical notes

The extension uses Firefox Manifest V3 and the WebExtensions Native Messaging API. The content script sends detections to the background script; only the background script communicates with the local native helper. The popup requests the optional `websiteContent` data permission at the user's explicit **Execute locally** action before the command is passed to that helper. Execution results are stored in Firefox extension-local storage for later review and copying.

## Mozilla AMO review notes — 1.2.9

- The manifest declares a stable Gecko add-on ID, Firefox 140.0 as its minimum version, and `incognito: "not_allowed"` so private-window content is not collected or stored. Firefox 140+ provides the built-in data-collection consent UI required for new AMO submissions.
- `data_collection_permissions.required` is `none`. Optional `personalCommunications` is requested from the direct-message and **Send report to ChatGPT** buttons. Optional `websiteContent` is requested from the **Execute locally** button before a detected command is handed to the native helper.
- Stored command detections, source-page metadata, local execution results, and dock state remain in Firefox extension-local storage. A selected command is passed to the separately installed native helper on the same computer only after the user clicks **Execute locally** and grants the optional data permission.
- No analytics, telemetry, developer server, remote JavaScript, remote modules, eval-based code, or obfuscated code are used. The packaged extension contains its own JavaScript, CSS, HTML, and icons.
- Required API permissions are limited to `storage`, `nativeMessaging`, and `clipboardWrite`. The background script uses Firefox's Tabs API to verify the active tab, relay approved messages, and open the About page; the add-on does not request the broad `tabs` permission. Existing host permissions limit page access to `chatgpt.com` and `chat.openai.com`.
- `PRIVACY.md` and `privacy.html` explain local storage, local native-host execution, optional user-initiated data transmission, and the exclusion of Private Browsing windows. Provide a publicly hosted privacy-policy URL in the AMO listing before submission.
- The extension uses a native messaging host. Reviewers must be told that the native host is a separate Linux-side helper and supplied with its install instructions; AMO distribution cannot install that native helper automatically.
- Automated smoke tests are included, but a real Firefox 140+ test and AMO validation/review are still required. This package is prepared for review; acceptance or signing is determined by Mozilla.


## Version 1.2.6 submission verification

Commander Po does not treat a cleared or detached composer as proof of submission. After activating the native Send control, it waits for a new user-authored message in the visible conversation whose text matches the complete execution report. If that evidence is not observed, the popup reports an unconfirmed outcome and instructs the user to inspect the conversation before retrying.

The content script also coalesces simultaneous requests for the same report, remembers attempted/confirmed report text for the lifetime of the page, and checks for an already-visible identical user message before sending. These protections reduce duplicate risk but cannot provide a durable exactly-once guarantee across browser/page reloads or changes to ChatGPT's private interface.

The included Node.js smoke tests validate DOM-level behavior only. A release is not approved until a real Firefox session confirms the complete report appears as a submitted user message.


## Version 1.2.7 command-list readability

The detected command is now the prominent text in each queue row. The originating conversation title is shown beneath it as a smaller, muted `SOURCE` label. Multi-line command previews retain line breaks; open a row to inspect the complete command. This is a presentation-only update and does not change command recognition, execution, or ChatGPT report delivery.


## Version 1.2.9 — 2026-12-16

- Fixed the dock so wide ChatGPT pages reserve real content width by contracting the body's used layout width; the app shell reflows to the remaining space rather than remaining underneath the panel.
- Changed narrow-window behavior to use the overlay when the viewport is less than 1160 px wide, preserving a usable ChatGPT conversation area.
- Moved all tab lookup and content-script message delivery out of `popup.js` and into `background.js`. The toolbar popup and embedded dock now use `runtime.sendMessage`, avoiding `browser.tabs` being undefined in the dock iframe.
- Moved dock pin/unpin into the same background message bridge. Unpin teardown is briefly deferred so the iframe can receive its acknowledgement before it is removed.
- Added background-relay tests covering active ChatGPT tab validation, direct messages, execution reports, permission enforcement, pin/unpin, and untrusted senders.

## Version 1.2.8 — 2026-12-16

- Added a persistent right-side dock that stays pinned across ChatGPT page reloads and reserves page width on desktop.
- Added a direct message composer in the extension popup and dock. Its **Send** action activates ChatGPT's visible Send control and confirms a new user-authored message before displaying success.
- Kept execution-report delivery on the same confirmed-send path; it does not stop at inserting text into ChatGPT's composer.
- Added a compact About section with developer name, project page, and contact email.
- Added a privacy policy and Mozilla reviewer notes.
- Declared Firefox built-in optional `personalCommunications` and `websiteContent` data permissions, requested from their matching explicit Send and Execute locally actions. Minimum supported Firefox version is 140.0.
