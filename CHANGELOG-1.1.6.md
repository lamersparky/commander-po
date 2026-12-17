# Commander Po 1.1.6

## Completion detection recovery

- Removed the fragile requirement that a Copy-turn button be nested inside the newest assistant-turn container. ChatGPT changes this DOM placement, which could prevent all captures.
- Uses the disappearance of ChatGPT's active stop-generation control as the completion signal, then scans the completed conversation once.
- Retains the no-timer design, streamed-content suppression, command validation, duplicate fingerprints, and 1.1.5 flower/wolf mascot artwork.
