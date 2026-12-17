# Commander Po — AMO reviewer notes (1.2.9)

## What the add-on does

Commander Po runs only on `https://chatgpt.com/*` and `https://chat.openai.com/*` in normal browsing windows. The manifest sets `incognito: "not_allowed"`; the add-on is unavailable in Private Browsing windows so private-page content is not stored. It observes completed fenced shell code blocks, stores detected command records in Firefox extension-local storage, and displays those records in its toolbar popup and persistent right-side dock.

## Native helper setup

The extension uses Firefox Native Messaging to call a separate Linux helper. The helper is included at `native-host/commander_po_host.py`. To install it for a test account, extract the package and run `native-host/install.sh`. The installer registers the native messaging host under the reviewer's home directory. The helper runs commands only after the user clicks the clearly labelled **Execute locally** button and grants Firefox the optional `websiteContent` data permission. Commands run as the logged-in user through `/bin/bash -lc`; Commander Po does not elevate privileges.

The native host is an additional local installation requirement and is not installed automatically by AMO. The add-on can be reviewed for UI, scanning, and messaging without executing any commands. The host is a powerful local shell executor, not a sandbox: it runs exactly the selected command with the logged-in user’s privileges. A command can modify files, access the network, or perform other actions that the user account is allowed to perform. The user sees the complete command and must click **Execute locally**; no command is run automatically.

## Message submission and data permission

The manifest declares `required: ["none"]` and optional `personalCommunications` and `websiteContent`. The optional `personalCommunications` permission gates both the direct message composer and the saved execution-report **Send report to ChatGPT** action. It is requested in response to the user's explicit Send button click. The optional `websiteContent` permission gates transfer of the selected ChatGPT command text to the separate local native helper; it is requested in response to the user's explicit **Execute locally** click. Once `personalCommunications` is granted, the content script places the selected text into an empty ChatGPT composer, activates ChatGPT's visible Send button, and waits for a new user-authored message containing the complete text. If a draft is already present, the operation stops without modifying it. If the matching user message cannot be observed, the extension reports an unconfirmed outcome rather than success.

## Local data and network behavior

Detected command text, source-page metadata, execution results, and dock state remain in Firefox extension-local storage. On an explicit Execute locally action, the selected command text is transferred by Firefox Native Messaging to the native helper on the same computer; the helper runs it as the logged-in user. A command may itself access the network, files, or other system resources according to its contents. Commander Po has no analytics, telemetry endpoint, account system, developer server, or remote executable-code dependency. ChatGPT itself transmits user-approved messages through the user's existing ChatGPT session.

The extension's top-bar **About** button opens `about.html` in a new tab. That page identifies developer Steven Christopher Lamer, links the project site and source repository, provides the developer's email, and links the privacy policy. See `privacy.html` and `PRIVACY.md` for the user-facing privacy explanation.

## Code and permissions

The package uses readable, unminified JavaScript and CSS, no third-party executable libraries, no `eval`, no remotely loaded scripts, and no content security policy weakening. Manifest API permissions are limited to `storage`, `nativeMessaging`, and `clipboardWrite`. The background script uses Firefox's Tabs API to verify the active ChatGPT tab, relay user-approved page messages, and open the bundled About page; it does not request the broad `tabs` permission. The declared ChatGPT host permissions scope access to the matching ChatGPT tabs. Host permissions are limited to the two ChatGPT origins. Firefox optional data types are limited to `websiteContent` for a user-selected command passed to the local native helper and `personalCommunications` for user-selected content sent to ChatGPT.

## Testing

Run the included Node.js tests from the project directory:

```sh
node tests/content-scanner-smoke.cjs
node tests/send-result-smoke.cjs
node tests/popup-tree-smoke.cjs
node tests/dock-smoke.cjs
node tests/background-relay-smoke.cjs
node tests/about-page-smoke.cjs
node tests/manifest-mozilla-smoke.cjs
```

These are DOM and package smoke tests. Live ChatGPT behavior still depends on the website's current composer DOM and must be checked in a real Firefox 140+ session.
