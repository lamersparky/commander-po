# Commander Po 1.2.6 — Build and Test Report

**Build ID:** CP-2026-11-14-01-R1  
**Base source:** Commander Po 1.2.5 source archive supplied in this conversation  
**Candidate status:** Development candidate; release NOT approved  
**Build date:** 2026-11-14

## Summary

The 1.2.6 candidate changes the Send workflow's success criterion. A successful result now requires a newly observed, user-authored ChatGPT conversation message whose normalized text matches the complete execution report. Clearing or detaching the composer is not sufficient evidence.

The candidate preserves the 1.2.5 project structure, native host, command collection/execution implementation, and existing UI. It changes the extension version to 1.2.6 and updates the Send workflow, tests, changelog, and documentation.

## Changes

- Composer discovery prefers the identified ChatGPT composer and chooses the last visible candidate for layouts exposing multiple candidates, following the approach found in the recovered LamerTermGPT 0.2.0 content script.
- Supports textarea/input insertion through the native value setter and contenteditable insertion through an editor transaction where available, with a fallback and post-insertion text check.
- Preserves a pre-existing draft; it will not overwrite a non-empty composer.
- Activates ChatGPT's visible native Send control once.
- Waits up to 12 seconds for a new user-authored message containing the complete report.
- Treats composer clearing alone as an unconfirmed result.
- Coalesces simultaneous same-report requests, blocks repeat attempts after an uncertain send, remembers confirmed reports for the current page lifetime, and detects an identical report already visible in the conversation.
- Popup success requires both `ok: true` and `submitted: true` from the content script.

## Automated verification

The following checks passed in the build environment:

| Check | Result |
|---|---|
| `node --check content.js` | PASS |
| `node --check popup.js` | PASS |
| `node --check background.js` | PASS |
| `tests/content-scanner-smoke.cjs` | PASS — 5/5 |
| `tests/popup-tree-smoke.cjs` | PASS |
| `tests/send-result-smoke.cjs` | PASS |
| `python -m json.tool manifest.json` | PASS |
| `python -m py_compile native-host/commander_po_host.py` | PASS |

The Send workflow tests cover textarea and contenteditable composers, newly rendered user-message confirmation, delayed rendering, simultaneous duplicate requests, same-page repeat suppression, an already-present report, draft preservation, disabled/missing controls, uncertain submission outcomes, and payload validation. The popup test also verifies that a transport response with `ok: true` but without `submitted: true` is rejected.

## Not verified

- No live Firefox/ChatGPT session was available in this build environment. The Firefox executable was not available on PATH, and this environment cannot operate the user's logged-in ChatGPT tab.
- Therefore, actual submission against the current production ChatGPT DOM, real React/editor state synchronization, network acceptance, and rendered user-message confirmation remain unverified.
- ChatGPT's DOM is not a stable public API. A selector or markup change can cause a safe failure. This candidate deliberately reports an unconfirmed result rather than a false success.
- Duplicate protection is best-effort, not a durable exactly-once guarantee across page reloads, extension reloads, or cases where ChatGPT accepted a message but its user-message DOM is not observable before a reload. On an uncertain result, inspect the conversation before retrying.

## Release decision

**NOT APPROVED FOR RELEASE.** The candidate is suitable for manual installation and controlled acceptance testing only. Do not describe it as a verified fix until the report appears as a submitted user message in a real Firefox/ChatGPT session and duplicate/draft-preservation checks pass there.

## Manual acceptance procedure

1. Back up or disable the currently installed Commander Po version before loading this candidate.
2. Install the native helper only if it is not already installed; this candidate does not change the native helper protocol.
3. In Firefox, open `about:debugging#/runtime/this-firefox` and load the candidate's `manifest.json` using **Load Temporary Add-on…**.
4. Reload the ChatGPT tab after loading the extension.
5. Generate a harmless shell command result with distinctive stdout/stderr markers and a known exit code.
6. Click Commander Po's explicit **Send** action once.
7. Verify the entire formatted report appears as a new user-authored message in the conversation without pressing ChatGPT's native Send button.
8. Verify the popup changes to **Submitted** only after that user message appears.
9. Repeat with a non-empty unsent ChatGPT draft; Commander Po must refuse and leave the draft byte-for-byte unchanged.
10. Test a delayed/failed submission. The popup must report failure or uncertainty, never success based only on composer clearing. Inspect the conversation before any retry.
11. Click Send twice rapidly for the same report; verify only one user message appears.

Temporary add-ons are removed when Firefox restarts. A persistent Firefox installation requires Mozilla signing/distribution.
