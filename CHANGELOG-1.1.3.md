# Commander Po 1.1.3

## Streaming capture fix
- Detection now waits 1.2 seconds after a code node's last observed mutation before evaluating it.
- Repeated scans reset the pending timer, so partial streaming snapshots are not submitted as separate commands.
- Detached code nodes from ChatGPT re-renders are ignored.
- Fingerprinting still occurs only after the stable, final text is evaluated.

This intentionally adds approximately 1.2 seconds after a code block stops changing before it appears in Commander Po.
