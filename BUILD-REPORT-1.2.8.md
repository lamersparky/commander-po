# Commander Po 1.2.8 — build and validation report

**Release candidate date:** December 16, 2026  
**Source base:** Commander Po 1.2.7 source archive  
**Package version:** 1.2.8  
**Gecko ID:** `commander-po@domainoflamer.local`  
**Minimum Firefox:** 140.0

## Implemented

- Persistent, right-side Commander Po dock, using an isolated extension iframe. Pin state is kept in Firefox local extension storage. On wide pages the dock reserves 440 px; on narrow pages it becomes an overlay. Resize and unpin restore the page's original inline body layout values.
- Direct message composer. Its **Send to ChatGPT** action calls the content script, inserts the message into an empty ChatGPT composer, activates the visible ChatGPT Send button, and waits for a new matching user-authored message before displaying success.
- Saved execution reports now use the explicit **Send report to ChatGPT** action and the same verified submit path. It does not report success merely because the composer was populated or cleared.
- Existing unsent ChatGPT drafts are preserved. Unconfirmed submits are treated as uncertain to avoid an automatic duplicate retry.
- **Execute locally** requests Firefox's optional `websiteContent` data permission before passing the selected ChatGPT command text to the local native helper. The helper remains a separate Linux-side installation.
- ChatGPT message/report delivery requests Firefox's optional `personalCommunications` data permission.
- Added an About section with developer `Steven Christopher Lamer`, project URL `https://lamersparky.github.io/let-there-be-source/`, and `dofsparky@atomicmail.io`.
- Added end-user privacy policy and AMO reviewer notes.
- Disabled Private Browsing access (`incognito: "not_allowed"`) so private-session content is never added to persistent extension storage.

## Automated validation

The following checks passed in the build container:

```text
node --check content.js
node --check popup.js
node --check background.js
node tests/content-scanner-smoke.cjs
node tests/send-result-smoke.cjs
node tests/popup-tree-smoke.cjs
node tests/dock-smoke.cjs
node tests/manifest-mozilla-smoke.cjs
python3 -m py_compile native-host/commander_po_host.py
python3 -m json.tool manifest.json
```

Coverage includes code-block detection, actual Send-button activation in a simulated ChatGPT DOM, confirmation of a newly-rendered user message, markdown normalization, duplicate and uncertainty protection, existing draft preservation, denied Firefox data-permission behavior, persistent dock and responsive resizing, manifest data-permission declarations, developer/About details, and required packaging files.

## Not yet verified

- No live Firefox 140+ instance or authenticated ChatGPT session was available in the build container. The extension still needs an end-to-end live test against the current ChatGPT composer DOM.
- `web-ext lint` / AMO's current validator was not available in the build container. Run AMO validation before upload.
- Mozilla must review and sign the XPI; this source package does not claim AMO approval.
- The privacy policy is bundled as `privacy.html` and `PRIVACY.md`, but the public policy URL has not yet been published. The AMO listing requires a publicly accessible privacy-policy URL because user-approved messages and command text are transmitted outside the extension (to ChatGPT and the local native host respectively).
- The native host is not installed by AMO. Linux users must install it separately with `native-host/install.sh`. It executes the exact selected shell command with the logged-in user's privileges; it is not a sandbox.

## Mozilla review posture

The MV3 manifest declares a stable Gecko ID, Firefox 140.0 minimum, `required: ["none"]`, optional `personalCommunications` and `websiteContent` categories, and `incognito: "not_allowed"`, narrow ChatGPT host permissions, and a single web-accessible iframe resource (`popup.html`). No remote executable code, telemetry, developer server, or `eval` is included. Mozilla's review outcome is not guaranteed; reviewers may scrutinize the native shell-execution capability and data transfers under the Add-on Policies.
