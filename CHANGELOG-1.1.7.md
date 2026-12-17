# Commander Po 1.1.7

## Sealed code-block capture

- Replaced the global stop-button-only completion gate with per-code-block state.
- Waits for the code block's own Copy code control, then verifies stable contents before capture.
- Watches `characterData` mutations so streamed React text updates are observed.
- Ignores hidden/stale stop controls and treats visible generation controls as an additional wait condition.
- Scans only assistant-authored fenced blocks and marks each block consumed once.
- Inline-code capture is temporarily disabled; ordinary prose is never scanned.

## Validation

- `node --check` passed for content, background, and popup scripts.
- Manifest JSON parsed and version confirmed as 1.1.7.
- XPI and source ZIP archive integrity checked.
- Live Firefox/ChatGPT acceptance remains to be confirmed on the user's workstation.
