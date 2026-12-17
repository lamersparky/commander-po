# Commander Po 1.2.10

- Set Firefox `strict_min_version` to `142.0`, matching the introduction of
  `browser_specific_settings.gecko.data_collection_permissions`.
- This resolves the AMO compatibility warning caused by declaring data
  collection permissions while advertising Firefox 140 support.
- No runtime code changes from 1.2.9.

## 1.2.9 — 2026-12-16 (dock layout and background relay fixes)

- Fixed the desktop dock to reserve actual page content width by contracting the body's used layout width with a right-side margin, then constraining the ChatGPT root to the resulting space.
- Kept the dock as an overlay on narrower viewports where reserving 440 px would leave too little room for ChatGPT.
- Moved tab lookup and ChatGPT content-script messaging into the privileged background script. The dock iframe and toolbar popup now communicate through `runtime.sendMessage` and do not call `browser.tabs` directly.
- Routed pin/unpin through the background script and added an explicit state message from the background to the content script. Iframe teardown is deferred after Unpin so the action can complete.
- Added a top-bar **About** button that opens the bundled About page in a new tab.
- Kept API permissions minimal; background tab operations use the existing scoped ChatGPT host permissions without requesting broad `tabs` access.
- Added regression tests for layout reflow, direct dock unpin, About-page opening, no-permission cases, and non-ChatGPT-tab rejection.

## 1.2.8 — 2026-12-16 (right dock, direct messaging, AMO preparation)

- Added a persistent right-side dock with desktop page-width reservation and responsive overlay behavior for narrow windows.
- Added a direct ChatGPT message composer in both the toolbar popup and dock.
- Routed direct messages and saved shell-execution reports through ChatGPT's visible Send button and a new-user-message confirmation check.
- Kept existing ChatGPT drafts intact; sends fail without overwriting an existing draft.
- Added an About section for developer Steven Christopher Lamer, project site, and support email.
- Added `privacy.html`, `PRIVACY.md`, and AMO reviewer guidance.
- Declared optional `personalCommunications` and `websiteContent` data use under Firefox's built-in consent mechanism. ChatGPT sends request consent from the Send buttons; local native-helper transfers request consent from **Execute locally**.
- Raised the minimum Firefox version to 140.0 for the built-in data-collection consent experience.

## 1.2.7 — 2026-11-14 (UI clarity candidate)

- Made detected shell commands the primary, larger, higher-contrast text in each queue row.
- Moved the command preview above its source conversation title.
- Reduced the source conversation title to a compact, muted context label.
- Preserved line breaks in multi-line command previews and show up to three lines before clipping.
- Corrected the popup version label to match the manifest.
- No command detection, execution, native-host, or report-submission behavior was intentionally changed.

## 1.2.6 — 2026-11-14 (development candidate)

- Replaced composer-clear success detection with conversation-level confirmation: a new user-authored message must contain the complete report.
- Composer discovery now prefers ChatGPT's identified composer and selects the last visible candidate.
- Added contenteditable insertion through an editor transaction where supported, with a guarded fallback.
- Preserved existing draft protection and in-flight duplicate suppression.
- Real Firefox/ChatGPT acceptance remains required; automated DOM tests are not proof of a live service submission.
