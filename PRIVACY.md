# Commander Po Privacy Policy — Version 1.2.9

**Effective date:** December 16, 2026  
**Developer:** Steven Christopher Lamer  
**Contact:** dofsparky@atomicmail.io  
**Project:** https://lamersparky.github.io/let-there-be-source/

Commander Po stores detected shell command text, source-page metadata, timestamps, execution results, and the right-side dock preference in Firefox extension-local storage. It does not transmit conversation scans, detected commands, terminal output, browsing history, or other stored records to the developer.

When the user explicitly selects **Execute locally**, the selected shell command, which was detected from visible ChatGPT page content, is sent by Firefox Native Messaging to the Commander Po native helper installed on the same computer. Firefox requests the optional `websiteContent` data permission at that action. The helper executes the command with Bash as the current logged-in user and returns stdout, stderr, and the exit status to the extension. The helper is local, but a command itself can access files, the network, or other system resources according to what the command does and the current user’s privileges. Review every command before execution.

When the user explicitly presses **Send to ChatGPT** or **Send report to ChatGPT**, Commander Po requests Firefox's optional `personalCommunications` data permission, inserts only the selected message or execution report into the visible ChatGPT composer, activates ChatGPT's visible Send control, and verifies that the content appears as a new user message. The website transmits the message through the user's existing ChatGPT session. The developer does not receive a copy. This feature is not used unless the user initiates it and Firefox grants the optional permission.

The extension requests the `storage`, `nativeMessaging`, and `clipboardWrite` API permissions, plus host access to `chatgpt.com` and `chat.openai.com`. The background script uses Firefox's Tabs API only to check whether the active tab is a ChatGPT page, relay a user-initiated message to that page, and open the bundled About page. The extension does not request the broad `tabs` permission; the declared ChatGPT host permissions scope the tab URL access. The active tab URL is not stored or transmitted to the developer. Firefox’s optional `websiteContent` data permission gates passing the selected ChatGPT command to the local native helper; `personalCommunications` gates user-initiated message and report submission to ChatGPT. Users can delete saved command records, clear the queue, disable the dock, or revoke the optional data permission in Firefox's Add-ons Manager.

Commander Po is not available in Firefox Private Browsing windows. The manifest disables private-window access so private-session page content is not added to the persistent command queue.
