# Commander Po 1.2.0

- Replaced the flat command-card stack with a compact, collapsible command tree.
- Each command has an independent expandable row with a one-line command preview.
- Added Expand all / Collapse all controls for larger command queues.
- Preserved expanded rows across queue refreshes and command execution.
- Removed the second confirmation dialog from Execute; clicking Execute is the explicit approval.
- Kept the separate Clear all confirmation.

## Verification

- JavaScript syntax checks for content, background, and popup scripts.
- Content-scanner regression tests.
- Popup tree smoke tests for collapsed rows, expansion, immediate execution, output rendering, and expand/collapse-all controls.
- XPI archive integrity and manifest validation.
- Live Firefox testing remains to be performed by the user.
