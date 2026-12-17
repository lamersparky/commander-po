# Commander Po 1.1.9

- Added support for ChatGPT's current DIL-rendered assistant message roots using `[data-dil-response]`.
- Uses `data-dil-message-id` for stable per-response deduplication.
- Preserves explicit legacy user/assistant role markers as the higher-priority source, so user-authored code remains excluded.
- Added scanner regression coverage for current DIL response markup.

## Verification

- JavaScript syntax checks for content, background, and popup scripts.
- Scanner regression tests, including a DIL assistant block and a user-authored block.
- XPI archive integrity and manifest validation.

Live Firefox verification is still required.
