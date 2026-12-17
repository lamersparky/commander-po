# Commander Po 1.1.4

## Capture completion-state fix

- Removed the 1.2-second per-code-node stability timer.
- Detects active generation through ChatGPT's stop-generation control and streaming-state attributes.
- Waits for the stop control to disappear AND the newest assistant turn's `copy-turn-action-button` to appear.
- Scans the completed conversation once; streamed intermediate fragments are never submitted.
- Retains command validation, message-level fingerprints, background queue serialization, and explicit execution.

No elapsed-time timer or text-stability heuristic is used to decide when a response is complete.
