# Commander Po 1.2.9 — build and validation report

**Release candidate date:** December 16, 2026  
**Source base:** Commander Po 1.2.8 source package  
**Package version:** 1.2.9  
**Gecko ID:** `commander-po@domainoflamer.local`  
**Minimum Firefox:** 140.0

## Fixes

- Replaced padding-only dock reservation with a real body layout contraction: the body is set to auto width and receives a right margin equal to the dock width, which reduces its used layout width. The ChatGPT app shell is then constrained to `width: 100%`. Original inline styles are restored on Unpin and when moving into the narrow overlay mode.
- The dock reserves 440 px only when the viewport is at least 1160 px wide (440 px dock + 720 px minimum ChatGPT area). Narrower windows use the overlay mode rather than squeezing the conversation to an unusable width.
- Removed all direct `browser.tabs` access from `popup.js`. The toolbar popup and the embedded dock use `browser.runtime.sendMessage` to request tab operations from `background.js`.
- Background script validates that the active tab is ChatGPT, checks the optional `personalCommunications` data permission, then sends a direct message or execution report to the content script. Delivery is reported as successful only when the content script confirms a newly submitted user message.
- Pin and Unpin are handled through the background bridge. Unpin removes the persistent preference and defers content-script teardown briefly so the dock iframe can receive the acknowledgement.

## Validation performed

The following checks passed in the build container:

```text
node --check popup.js
node --check content.js
node --check background.js
node tests/content-scanner-smoke.cjs
node tests/send-result-smoke.cjs
node tests/popup-tree-smoke.cjs
node tests/dock-smoke.cjs
node tests/background-relay-smoke.cjs
node tests/about-page-smoke.cjs
node tests/manifest-mozilla-smoke.cjs
python3 -m py_compile native-host/commander_po_host.py
python3 -m json.tool manifest.json
```

The new popup regression harness intentionally omits `browser.tabs` to mirror the dock iframe context; it verifies that the popup still performs direct message, report delivery, pinning, and About navigation through the background relay. The background tests exercise the explicit Tabs API guard, About-page opening, active-tab validation, both message types, permission enforcement, explicit pin/unpin messages, and rejection of web-page senders. A separate About-page smoke test validates the toolbar button, background navigation, and displayed developer information.

The dock test verifies real body-width contraction through the computed right margin, app-shell reflow, narrow-screen overlay behavior, resize transitions, explicit unpin, teardown, and exact inline-style restoration. The About-page test verifies that the top-bar action asks the background to open the bundled extension page.

## Not yet independently verified

- No live authenticated Firefox/ChatGPT GUI session was available in the build container. The extension must still be loaded in Firefox and tested against the current ChatGPT DOM to confirm its responsive root layout and Send-button selectors behave as expected.
- The test suite simulates the ChatGPT page DOM and WebExtension APIs; it cannot prove real-world ChatGPT delivery.
- Mozilla's AMO validator and human review have not been run. This is a Mozilla-prepared release candidate, not an approved or signed add-on.
- The previously documented privacy-policy publication requirement remains unchanged.

## Mozilla compatibility notes

Firefox WebExtensions reserve privileged tab operations for extension contexts; a background script can use `tabs.query()` and `tabs.sendMessage()`, while content scripts and embedded page-facing code should communicate with extension logic using `runtime.sendMessage()`. The version 1.2.9 design keeps those operations in the background script and keeps optional data permission requests tied to explicit user clicks in the extension UI. The broad `tabs` permission is not requested; host access is restricted to the two ChatGPT origins.
