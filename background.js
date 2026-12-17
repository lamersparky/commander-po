"use strict";

const STORAGE_KEY = "commanderPoCommands";
const MAX_COMMANDS = 100;
const NATIVE_HOST = "com.domainoflamer.commander_po";
const CHAT_ORIGINS = new Set(["https://chatgpt.com", "https://chat.openai.com"]);
const DOCK_STORAGE_KEY = "commanderPoDockEnabled";
const PERSONAL_COMMUNICATIONS = { data_collection: ["personalCommunications"] };


function isChatUrl(url) {
  try {
    return CHAT_ORIGINS.has(new URL(url || "").origin);
  } catch {
    return false;
  }
}

async function getActiveChatTab() {
  if (!browser.tabs || typeof browser.tabs.query !== "function") {
    throw new Error("Firefox did not expose the Tabs API to Commander Po. Check that the extension's tabs permission is enabled, then reload the add-on.");
  }
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  const tab = tabs?.[0];
  if (!tab?.id || !isChatUrl(tab.url)) {
    throw new Error("The active tab is not ChatGPT. Open a ChatGPT conversation and try again.");
  }
  return tab;
}

async function submitToActiveChat(message) {
  if (message.kind !== "message" && message.kind !== "report") {
    return { ok: false, submitted: false, error: "Unknown ChatGPT submission type." };
  }
  if (typeof message.payload !== "string" || !message.payload.trim() || message.payload.length > 100000) {
    return { ok: false, submitted: false, error: "Message is empty or exceeds the 100,000-character limit." };
  }
  const hasConsent = await browser.permissions.contains(PERSONAL_COMMUNICATIONS);
  if (!hasConsent) {
    return { ok: false, submitted: false, error: "Firefox personal-communications permission is not granted. No message was sent." };
  }
  let tab;
  try {
    tab = await getActiveChatTab();
  } catch (error) {
    return { ok: false, submitted: false, error: error.message || String(error) };
  }
  const type = message.kind === "report" ? "COMMANDER_PO_SEND_RESULT" : "COMMANDER_PO_SEND_MESSAGE";
  try {
    return await browser.tabs.sendMessage(tab.id, { type, payload: message.payload });
  } catch (error) {
    return {
      ok: false,
      submitted: false,
      error: `Could not reach the ChatGPT content script. Reload the ChatGPT tab and try again. (${error.message || error})`
    };
  }
}

// Serialize detection writes: simultaneous MutationObserver messages must not
// all read the same old queue and insert duplicate records.
let commandDetectionQueue = Promise.resolve();

function isChatSender(sender) {
  try {
    return CHAT_ORIGINS.has(new URL(sender.url || "").origin);
  } catch {
    return false;
  }
}

function isExtensionPage(sender) {
  return Boolean(sender.url && sender.url.startsWith(browser.runtime.getURL("")));
}

async function getCommands() {
  const data = await browser.storage.local.get(STORAGE_KEY);
  return Array.isArray(data[STORAGE_KEY]) ? data[STORAGE_KEY] : [];
}

async function saveCommands(commands) {
  const bounded = commands.slice(0, MAX_COMMANDS);
  await browser.storage.local.set({ [STORAGE_KEY]: bounded });
  await updateBadge(bounded.length);
}

async function updateBadge(count) {
  try {
    await browser.action.setBadgeText({ text: count ? String(Math.min(count, 99)) : "" });
    await browser.action.setBadgeBackgroundColor({ color: "#7c3aed" });
  } catch { /* Badge APIs may be unavailable in older Firefox builds. */ }
}

browser.runtime.onInstalled.addListener(async () => {
  const commands = await getCommands();
  await updateBadge(commands.length);
});

browser.runtime.onMessage.addListener(async (message, sender) => {
  if (!message || typeof message !== "object") return undefined;

  if (message.type === "COMMAND_DETECTED") {
    const processDetection = async () => {
    if (!isChatSender(sender)) return { ok: false, error: "Rejected source: commands are only collected from ChatGPT pages." };
    if (typeof message.command !== "string" || !message.command.trim() || message.command.length > 16000) {
      return { ok: false, error: "Invalid or oversized command." };
    }

    const command = message.command.trim();
    const pageUrl = String(message.pageUrl || "").slice(0, 1000);
    const messageId = String(message.messageId || "").slice(0, 200);
    const commands = await getCommands();

    // Check the entire retained queue, not only the most recent dozen. This
    // catches duplicate scans when the same ChatGPT turn is re-rendered.
    const duplicate = commands.some((item) =>
      item.command === command && item.pageUrl === pageUrl && item.messageId === messageId
    );
    if (duplicate) return { ok: true, duplicate: true };

    const record = {
      id: `${Date.now().toString(36)}-${crypto.randomUUID()}`,
      command,
      language: String(message.language || "detected").slice(0, 40),
      role: String(message.role || "conversation").slice(0, 40),
      source: String(message.source || "code block").slice(0, 40),
      pageUrl,
      pageTitle: String(message.pageTitle || "ChatGPT").slice(0, 200),
      messageId,
      timestamp: Date.now(),
      lastResult: null,
      executedAt: null
    };

    await saveCommands([record, ...commands]);
    return { ok: true, id: record.id };
    };
    const pending = commandDetectionQueue.then(processDetection);
    commandDetectionQueue = pending.catch(() => undefined);
    return pending;
  }

  if (!isExtensionPage(sender)) return { ok: false, error: "Rejected extension message source." };


  if (message.type === "OPEN_ABOUT_PAGE") {
    if (!isExtensionPage(sender)) return { ok: false, error: "Rejected About-page request source." };
    if (!browser.tabs || typeof browser.tabs.create !== "function") {
      return { ok: false, error: "Firefox did not expose the Tabs API. Enable the tabs permission and reload Commander Po." };
    }
    try {
      const tab = await browser.tabs.create({ url: browser.runtime.getURL("about.html") });
      return { ok: true, tabId: tab?.id ?? null };
    } catch (error) {
      return { ok: false, error: `Could not open Commander Po's About page: ${error.message || error}` };
    }
  }

  if (message.type === "SUBMIT_CHATGPT_MESSAGE") {
    if (!isExtensionPage(sender)) return { ok: false, submitted: false, error: "Rejected message source." };
    return submitToActiveChat(message);
  }

  if (message.type === "SET_DOCK_PINNED") {
    if (!isExtensionPage(sender)) return { ok: false, error: "Rejected dock-control source." };
    const enabled = message.enabled === true;
    let targetTab = null;
    if (enabled) {
      try {
        targetTab = await getActiveChatTab();
      } catch (error) {
        return { ok: false, enabled: false, error: error.message || String(error) };
      }
    } else {
      // When Unpin is clicked inside the dock, target the current ChatGPT tab
      // directly. If focus changed, the stored preference still removes it
      // when the original tab next processes its storage event.
      try { targetTab = await getActiveChatTab(); } catch { /* preference is still cleared below */ }
    }
    await browser.storage.local.set({ [DOCK_STORAGE_KEY]: enabled });
    if (targetTab?.id && typeof browser.tabs?.sendMessage === "function") {
      try {
        await browser.tabs.sendMessage(targetTab.id, { type: "COMMANDER_PO_SET_DOCK", enabled });
      } catch {
        // The content script may not be present on a just-loaded page. The
        // storage preference remains authoritative and is applied on load.
      }
    }
    return { ok: true, enabled };
  }

  if (message.type === "GET_COMMANDS") {
    return { ok: true, commands: await getCommands() };
  }

  if (message.type === "DELETE_COMMAND") {
    const commands = (await getCommands()).filter((item) => item.id !== message.id);
    await saveCommands(commands);
    return { ok: true };
  }

  if (message.type === "CLEAR_COMMANDS") {
    await saveCommands([]);
    return { ok: true };
  }

  if (message.type === "EXECUTE_COMMAND") {
    const commands = await getCommands();
    const record = commands.find((item) => item.id === message.id);
    if (!record) return { ok: false, error: "That command is no longer in the queue." };

    try {
      const result = await browser.runtime.sendNativeMessage(NATIVE_HOST, {
        action: "execute",
        command: record.command
      });

      // Keep the latest result with the queued command so the output and its
      // Copy output button remain available after the popup is reopened.
      const updated = commands.map((item) => item.id === record.id
        ? { ...item, lastResult: result, executedAt: Date.now() }
        : item);
      await saveCommands(updated);
      return { ok: true, result };
    } catch (error) {
      return {
        ok: false,
        error: `Could not reach the local Commander Po helper. Run native-host/install.sh, then restart Firefox. Details: ${error.message || error}`
      };
    }
  }

  if (message.type === "CHECK_NATIVE_HOST") {
    try {
      const result = await browser.runtime.sendNativeMessage(NATIVE_HOST, { action: "ping" });
      return { ok: true, result };
    } catch (error) {
      return { ok: false, error: error.message || String(error) };
    }
  }

  return undefined;
});
