"use strict";

const $ = (selector) => document.querySelector(selector);
const commandList = $("#commandList");
const emptyState = $("#emptyState");
const countText = $("#countText");
const clearButton = $("#clearButton");
const treeToggleButton = $("#treeToggleButton");
const dockToggleButton = $("#dockToggleButton");
const aboutButton = $("#aboutButton");
const chatMessageInput = $("#chatMessageInput");
const sendMessageButton = $("#sendMessageButton");
const messageStatus = $("#messageStatus");
const DOCK_STORAGE_KEY = "commanderPoDockEnabled";
const DOCK_MODE = typeof location !== "undefined" && new URLSearchParams(location.search).get("dock") === "1";
let dockEnabled = false;
const expandedCommandIds = new Set();
const sendingCommandIds = new Set();

if (DOCK_MODE) document.body.classList.add("dock-mode");

function formatTime(timestamp) {
  try {
    return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" }).format(new Date(timestamp));
  } catch {
    return "recent";
  }
}

function makeButton(label, className, handler) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", handler);
  return button;
}

function commandPreview(command) {
  const value = String(command ?? "").trim() || "(empty command)";
  // Keep line breaks visible so multi-line shell constructs are identifiable
  // without opening the card. The full, unmodified command remains below.
  return value.length > 220 ? `${value.slice(0, 217)}…` : value;
}

function updateTreeToggle() {
  const nodes = [...commandList.querySelectorAll("details.command-node")];
  treeToggleButton.disabled = nodes.length === 0;
  treeToggleButton.textContent = nodes.length > 0 && nodes.every((node) => node.open)
    ? "Collapse all"
    : "Expand all";
}

async function copyText(text) {
  const value = String(text ?? "");
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch { /* Fall through to the selection-based clipboard fallback. */ }
  }

  const temporary = document.createElement("textarea");
  temporary.value = value;
  temporary.setAttribute("readonly", "");
  temporary.style.position = "fixed";
  temporary.style.opacity = "0";
  temporary.style.pointerEvents = "none";
  document.body.append(temporary);
  temporary.select();
  const copied = document.execCommand("copy");
  temporary.remove();
  if (!copied) throw new Error("Clipboard access was blocked. Select the text and copy it manually.");
}


function formatExecutionReport(record, result) {
  const lines = [
    "COMMANDER PO — EXECUTION REPORT",
    "",
    `Shell: Bash`,
    `Command: ${String(record.command ?? "")}`,
    `Exit code: ${result.returncode ?? (result.ok === false ? "unavailable" : "?")}`,
    `Duration: ${result.duration_ms !== undefined ? `${result.duration_ms} ms` : "unavailable"}`
  ];
  if (typeof result.stdout === "string" && result.stdout.length) lines.push("", "STANDARD OUTPUT:", result.stdout);
  if (typeof result.stderr === "string" && result.stderr.length) lines.push("", "STANDARD ERROR:", result.stderr);
  if (result.error && !result.stdout && !result.stderr) lines.push("", "EXECUTION ERROR:", String(result.error));
  if (!result.stdout && !result.stderr && !result.error) lines.push("", "No output.");
  return lines.join("\n");
}

async function sendResultToChatGPT(commandId, button) {
  if (sendingCommandIds.has(commandId)) return;
  sendingCommandIds.add(commandId);
  button.disabled = true;
  button.textContent = "Sending...";
  button.title = "";
  try {
    // Ask for Firefox's optional data-use consent directly from this explicit
    // button click. Tab lookup and delivery are performed by background.js.
    const dataPermission = browser.permissions.request({ data_collection: ["personalCommunications"] });
    if (!await dataPermission) throw new Error("Firefox permission to send personal communications to ChatGPT was not granted. No message was sent.");
    const response = await browser.runtime.sendMessage({ type: "GET_COMMANDS" });
    const record = response?.commands?.find((item) => item.id === commandId);
    if (!record?.lastResult) throw new Error("No persisted execution result is available for this command.");
    const report = formatExecutionReport(record, record.lastResult);
    const delivery = await browser.runtime.sendMessage({
      type: "SUBMIT_CHATGPT_MESSAGE",
      kind: "report",
      payload: report
    });
    if (!delivery?.ok || delivery?.submitted !== true) {
      throw new Error(delivery?.error || "ChatGPT submission was not independently confirmed.");
    }
    button.textContent = delivery.duplicate ? "Already sent" : "Submitted";
    button.title = delivery.duplicate
      ? "This exact report is already present as a submitted user message; no duplicate was sent."
      : "The complete execution report was confirmed as a user message in the ChatGPT conversation.";
  } catch (error) {
    button.textContent = "Send failed";
    button.title = error.message || String(error);
    button.setAttribute("aria-label", `Send failed: ${button.title}`);
  } finally {
    sendingCommandIds.delete(commandId);
    if (button.isConnected) button.disabled = false;
  }
}

function setMessageStatus(message, failed = false) {
  if (!messageStatus) return;
  messageStatus.textContent = message;
  messageStatus.classList?.toggle("error-text", failed);
}

async function sendChatMessage() {
  if (!chatMessageInput || !sendMessageButton || sendMessageButton.disabled) return;
  const message = chatMessageInput.value;
  if (!message.trim()) {
    setMessageStatus("Write a message first.", true);
    chatMessageInput.focus();
    return;
  }
  if (message.length > 100000) {
    setMessageStatus("Message exceeds the 100,000-character limit.", true);
    return;
  }

  sendMessageButton.disabled = true;
  sendMessageButton.textContent = "Sending…";
  setMessageStatus("Requesting permission and submitting to ChatGPT…");
  try {
    // Keep the permission request in the direct user-click call stack.
    const dataPermission = browser.permissions.request({ data_collection: ["personalCommunications"] });
    if (!await dataPermission) throw new Error("Firefox permission to send personal communications to ChatGPT was not granted. No message was sent.");

    // The background script owns tabs.query/tabs.sendMessage. This UI can run
    // either as the toolbar popup or inside a web-page iframe dock.
    const delivery = await browser.runtime.sendMessage({
      type: "SUBMIT_CHATGPT_MESSAGE",
      kind: "message",
      payload: message
    });
    if (!delivery?.ok || delivery?.submitted !== true) {
      throw new Error(delivery?.error || "ChatGPT submission was not independently confirmed.");
    }
    chatMessageInput.value = "";
    setMessageStatus(delivery.duplicate ? "This exact message was already sent." : "Sent — confirmed in the ChatGPT conversation.");
    sendMessageButton.textContent = delivery.duplicate ? "Already sent" : "Sent ✓";
  } catch (error) {
    setMessageStatus(error.message || String(error), true);
    sendMessageButton.textContent = "Send to ChatGPT";
  } finally {
    sendMessageButton.disabled = false;
  }
}

async function openAboutPage() {
  if (!aboutButton || aboutButton.disabled) return;
  aboutButton.disabled = true;
  const oldLabel = aboutButton.textContent;
  aboutButton.textContent = "Opening…";
  try {
    const response = await browser.runtime.sendMessage({ type: "OPEN_ABOUT_PAGE" });
    if (!response?.ok) throw new Error(response?.error || "Commander Po could not open the About page.");
    aboutButton.textContent = "About ✓";
  } catch (error) {
    aboutButton.textContent = oldLabel;
    if (messageStatus) setMessageStatus(error.message || String(error), true);
    else aboutButton.title = error.message || String(error);
  } finally {
    aboutButton.disabled = false;
  }
}

async function setDockPinned(nextEnabled) {
  if (!dockToggleButton) return;
  dockToggleButton.disabled = true;
  const oldLabel = dockToggleButton.textContent;
  dockToggleButton.textContent = nextEnabled ? "Pinning…" : "Unpinning…";
  try {
    const response = await browser.runtime.sendMessage({
      type: "SET_DOCK_PINNED",
      enabled: nextEnabled === true
    });
    if (!response?.ok) throw new Error(response?.error || "Commander Po could not update the dock state.");
    dockEnabled = response.enabled === true;
    dockToggleButton.textContent = dockEnabled ? "Unpin dock" : "Pin right";
    dockToggleButton.title = dockEnabled
      ? "Remove the persistent right-side Commander Po dock"
      : "Keep Commander Po docked on the right side of ChatGPT";
    if (messageStatus) setMessageStatus(dockEnabled ? "Commander Po dock pinned." : "Commander Po dock unpinned.");
  } catch (error) {
    dockToggleButton.textContent = oldLabel;
    if (messageStatus) setMessageStatus(error.message || String(error), true);
    else dockToggleButton.title = error.message || String(error);
  } finally {
    dockToggleButton.disabled = false;
  }
}

function resultText(result, failed = false) {
  if (failed) return result.error || "Unknown execution error.";
  const sections = [];
  if (result.stdout) sections.push(result.stdout);
  if (result.stderr) sections.push(`[stderr]\n${result.stderr}`);
  if (result.timed_out) sections.push("[COMMAND TIMED OUT]");
  if (result.truncated) sections.push("[OUTPUT TRUNCATED BY COMMANDER PO]");
  const output = sections.join("\n\n").trim();
  return output || (result.returncode === 0 ? "Command completed with no output." : "Command produced no output.");
}

function showResult(card, result, failed = false) {
  card.querySelector(".result")?.remove();
  const box = document.createElement("section");
  box.className = `result${failed ? " error" : ""}`;

  const head = document.createElement("div");
  head.className = "result-head";
  const title = document.createElement("span");
  title.textContent = failed ? "Execution unavailable" : `Finished · exit ${result.returncode ?? "?"}`;
  const duration = document.createElement("span");
  duration.textContent = result.duration_ms !== undefined ? `${result.duration_ms} ms` : "";
  head.append(title, duration);

  const output = document.createElement("pre");
  const text = resultText(result, failed);
  output.textContent = text;
  output.setAttribute("aria-label", "Command execution output");

  const actions = document.createElement("div");
  actions.className = "result-actions";
  const copy = makeButton("Copy output", "secondary copy-output", async () => {
    try {
      await copyText(text);
      copy.textContent = "Copied ✓";
    } catch (error) {
      copy.textContent = "Copy failed";
      copy.title = error.message || String(error);
    }
    window.setTimeout(() => { copy.textContent = "Copy output"; }, 1500);
  });
  const send = makeButton("Send report to ChatGPT", "secondary send-result", () => sendResultToChatGPT(card.dataset.commandId, send));
  send.title = "Send this saved execution report to ChatGPT and verify it appears as a user message";
  actions.append(copy, send);
  box.append(head, output, actions);
  card.querySelector(".node-content").append(box);
}

async function executeCommand(record, card, button) {
  // Clicking Execute is the explicit approval. No second confirmation dialog.
  button.disabled = true;
  button.textContent = "Requesting permission…";
  try {
    // The command text originates in ChatGPT page content and is handed to a
    // separate native helper. Request Firefox's optional website-content
    // data permission directly from this explicit Execute button click.
    const dataPermission = browser.permissions.request({ data_collection: ["websiteContent"] });
    if (!await dataPermission) {
      throw new Error("Firefox permission to pass ChatGPT command text to the local Bash helper was not granted. The command was not executed.");
    }
    const response = await browser.runtime.sendMessage({ type: "EXECUTE_COMMAND", id: record.id });
    if (!response?.ok) {
      showResult(card, { error: response?.error || "The command could not be executed." }, true);
    } else if (response.result?.ok) {
      // Storage persists the result; retain the node's expanded state on refresh.
      expandedCommandIds.add(record.id);
      await loadCommands();
    } else {
      showResult(card, { error: response.result?.error || "The native helper returned an error." }, true);
    }
  } catch (error) {
    showResult(card, { error: error.message || String(error) }, true);
  } finally {
    button.disabled = false;
    button.textContent = "Execute locally";
  }
}

function renderCommand(record) {
  const card = document.createElement("details");
  card.className = "command-node";
  card.dataset.commandId = record.id;
  card.open = expandedCommandIds.has(record.id);
  card.addEventListener("toggle", () => {
    if (card.open) expandedCommandIds.add(record.id);
    else expandedCommandIds.delete(record.id);
    updateTreeToggle();
  });

  const head = document.createElement("summary");
  head.className = "tree-summary";

  const caret = document.createElement("span");
  caret.className = "tree-caret";
  caret.setAttribute("aria-hidden", "true");

  const summaryMain = document.createElement("span");
  summaryMain.className = "summary-main";
  const preview = document.createElement("code");
  preview.className = "command-preview";
  preview.textContent = commandPreview(record.command);
  preview.setAttribute("aria-label", "Detected command preview");

  const title = document.createElement("span");
  title.className = "tree-title";
  title.textContent = `SOURCE · ${record.pageTitle || "ChatGPT conversation"}`;
  const meta = document.createElement("span");
  meta.className = "meta";
  meta.textContent = `${record.role || "conversation"} · ${record.language || "shell"} · ${formatTime(record.timestamp)}`;
  summaryMain.append(preview, title, meta);

  const badge = document.createElement("span");
  badge.className = "source-tag";
  badge.textContent = record.source || "command";
  head.append(caret, summaryMain, badge);

  const content = document.createElement("div");
  content.className = "node-content";

  const command = document.createElement("textarea");
  command.className = "command-text";
  command.readOnly = true;
  command.spellcheck = false;
  command.value = record.command;
  command.setAttribute("aria-label", "Full detected shell command");

  const actions = document.createElement("div");
  actions.className = "actions";
  const execute = makeButton("Execute locally", "execute", () => executeCommand(record, card, execute));
  const copy = makeButton("Copy command", "secondary", async () => {
    try {
      await copyText(record.command);
      copy.textContent = "Copied ✓";
    } catch {
      command.focus();
      command.select();
      copy.textContent = "Select to copy";
    }
    window.setTimeout(() => { copy.textContent = "Copy command"; }, 1500);
  });
  const dismiss = makeButton("Dismiss", "danger", async () => {
    await browser.runtime.sendMessage({ type: "DELETE_COMMAND", id: record.id });
    expandedCommandIds.delete(record.id);
    await loadCommands();
  });
  actions.append(execute, copy, dismiss);
  content.append(command, actions);
  card.append(head, content);

  if (record.lastResult) showResult(card, record.lastResult, !record.lastResult.ok);
  return card;
}

async function loadCommands() {
  const response = await browser.runtime.sendMessage({ type: "GET_COMMANDS" });
  const commands = response?.commands || [];
  commandList.replaceChildren(...commands.map(renderCommand));
  emptyState.hidden = commands.length > 0;
  countText.textContent = `${commands.length} command${commands.length === 1 ? "" : "s"} queued · newest first`;
  updateTreeToggle();
}

async function checkNativeHost() {
  const dot = $("#statusDot");
  const text = $("#statusText");
  try {
    const response = await browser.runtime.sendMessage({ type: "CHECK_NATIVE_HOST" });
    if (response?.ok && response.result?.ok) {
      dot.className = "dot ready";
      text.textContent = "Local command helper connected";
    } else {
      dot.className = "dot bad";
      text.textContent = "Local helper not installed — see README";
    }
  } catch {
    dot.className = "dot bad";
    text.textContent = "Local helper not reachable — see README";
  }
}

treeToggleButton.addEventListener("click", () => {
  const nodes = [...commandList.querySelectorAll("details.command-node")];
  const shouldExpand = !(nodes.length > 0 && nodes.every((node) => node.open));
  for (const node of nodes) {
    node.open = shouldExpand;
    const id = node.dataset.commandId;
    if (shouldExpand && id) expandedCommandIds.add(id);
    else if (id) expandedCommandIds.delete(id);
  }
  updateTreeToggle();
});

aboutButton?.addEventListener("click", openAboutPage);

if (dockToggleButton) {
  dockToggleButton.textContent = DOCK_MODE ? "Unpin dock" : "Pin right";
  dockToggleButton.title = DOCK_MODE ? "Remove the persistent right-side Commander Po dock" : "Keep Commander Po docked on the right side of ChatGPT";
  dockToggleButton.addEventListener("click", () => setDockPinned(!(DOCK_MODE || dockEnabled)));
}

sendMessageButton?.addEventListener("click", sendChatMessage);

if (chatMessageInput) {
  chatMessageInput.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      sendChatMessage();
    }
  });
}

clearButton.addEventListener("click", async () => {
  if (!window.confirm("Clear every detected command from Commander Po?")) return;
  await browser.runtime.sendMessage({ type: "CLEAR_COMMANDS" });
  expandedCommandIds.clear();
  await loadCommands();
});

loadCommands().catch((error) => {
  countText.textContent = `Could not load command queue: ${error.message || error}`;
});
checkNativeHost();

if (browser.storage?.local?.get) {
  browser.storage.local.get(DOCK_STORAGE_KEY).then((data) => {
    dockEnabled = data?.[DOCK_STORAGE_KEY] === true;
    if (dockToggleButton && !DOCK_MODE) dockToggleButton.textContent = dockEnabled ? "Unpin dock" : "Pin right";
  }).catch(() => {});
}

browser.storage?.onChanged?.addListener?.((changes, area) => {
  if (area === "local" && changes.commanderPoCommands) loadCommands().catch(() => {});
  if (area === "local" && changes[DOCK_STORAGE_KEY]) {
    dockEnabled = changes[DOCK_STORAGE_KEY].newValue === true;
    if (dockToggleButton && !DOCK_MODE) dockToggleButton.textContent = dockEnabled ? "Unpin dock" : "Pin right";
  }
});
