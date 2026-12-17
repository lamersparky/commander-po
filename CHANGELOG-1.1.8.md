# Commander Po 1.1.8

- Removed the brittle requirement for a recognizable ChatGPT “Copy code” toolbar.
- Made the sealed-block stability check retry while ChatGPT is generating, even when no further DOM mutation occurs.
- A code block is classified once its text is stable and generation has ended.
- Updated popup version label.

## Verification

- `node --check content.js`
- `node --check background.js`
- `node --check popup.js`
- `node tests/content-scanner-smoke.cjs`
