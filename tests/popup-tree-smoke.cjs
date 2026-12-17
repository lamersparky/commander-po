#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "popup.js"), "utf8");

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName.toLowerCase();
    this.children = [];
    this.parentElement = null;
    this.listeners = new Map();
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.hidden = false;
    this.disabled = false;
    this.open = false;
    this.isConnected = true;
  }

  append(...elements) {
    for (const element of elements) {
      if (!element) continue;
      element.parentElement = this;
      this.children.push(element);
    }
  }

  replaceChildren(...elements) {
    for (const child of this.children) child.parentElement = null;
    this.children = [];
    this.append(...elements);
  }

  addEventListener(type, callback) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(callback);
    this.listeners.set(type, listeners);
  }

  async dispatch(type) {
    const listeners = this.listeners.get(type) || [];
    for (const callback of listeners) await callback({ target: this, currentTarget: this });
  }

  async click() {
    if (this.disabled) return;
    await this.dispatch("click");
  }

  setAttribute(name, value) { this.attributes[name] = String(value); }
  focus() {}
  select() {}

  remove() {
    if (!this.parentElement) return;
    this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
    this.parentElement = null;
  }

  matches(selector) {
    if (selector.startsWith(".")) return this.className.split(/\s+/).includes(selector.slice(1));
    if (selector.startsWith("#")) return this.id === selector.slice(1);
    const [tag, classSelector] = selector.split(".");
    if (tag && this.tagName !== tag.toLowerCase()) return false;
    if (classSelector) return this.className.split(/\s+/).includes(classSelector);
    return this.tagName === selector.toLowerCase();
  }

  querySelector(selector) {
    if (selector.includes(" ")) {
      const [ancestorSelector, descendantSelector] = selector.split(/\s+/, 2);
      for (const candidate of this.querySelectorAll(ancestorSelector)) {
        const match = candidate.querySelector(descendantSelector);
        if (match) return match;
      }
      return null;
    }
    for (const child of this.children) {
      if (child.matches(selector)) return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }

  querySelectorAll(selector) {
    const found = [];
    const visit = (node) => {
      for (const child of node.children) {
        if (child.matches(selector)) found.push(child);
        visit(child);
      }
    };
    visit(this);
    return found;
  }
}

function makeHarness() {
  const ids = [
    "commandList", "emptyState", "countText", "clearButton", "treeToggleButton",
    "statusDot", "statusText", "dockToggleButton", "aboutButton", "chatMessageInput",
    "sendMessageButton", "messageStatus"
  ];
  const elements = new Map(ids.map((id) => {
    const element = new FakeElement("div");
    element.id = id;
    return [id, element];
  }));
  const body = new FakeElement("body");
  const commands = [
    {
      id: "cmd-1", command: "printf 'TREE ONE\\n'\nprintf 'SECOND LINE\\n'",
      language: "bash", role: "assistant", source: "code block",
      pageTitle: "Tree test one", timestamp: Date.now(), lastResult: null
    },
    {
      id: "cmd-2", command: "printf 'TREE TWO\\n'",
      language: "bash", role: "assistant", source: "code block",
      pageTitle: "Tree test two", timestamp: Date.now(), lastResult: null
    }
  ];
  const sent = [];
  const tabMessages = [];
  const localStorageWrites = [];
  const permissionRequests = [];
  let tabDelivery = { ok: true, submitted: true };
  let confirmationCalls = 0;

  const document = {
    body,
    querySelector(selector) {
      if (selector.startsWith("#")) return elements.get(selector.slice(1)) || null;
      return null;
    },
    createElement(tagName) { return new FakeElement(tagName); },
    execCommand() { return true; }
  };

  const browser = {
    permissions: { async request(details) { permissionRequests.push(details); return true; } },
    runtime: {
      async sendMessage(message) {
        sent.push(message);
        if (message.type === "GET_COMMANDS") return { ok: true, commands };
        if (message.type === "CHECK_NATIVE_HOST") return { ok: true, result: { ok: true } };
        if (message.type === "EXECUTE_COMMAND") {
          const record = commands.find((item) => item.id === message.id);
          const result = { ok: true, returncode: 0, stdout: "TREE EXECUTION OK", stderr: "", duration_ms: 4 };
          record.lastResult = result;
          return { ok: true, result };
        }
        if (message.type === "DELETE_COMMAND") return { ok: true };
        if (message.type === "CLEAR_COMMANDS") return { ok: true };
        if (message.type === "SUBMIT_CHATGPT_MESSAGE") {
          tabMessages.push(message);
          return tabDelivery;
        }
        if (message.type === "SET_DOCK_PINNED") {
          localStorageWrites.push({ commanderPoDockEnabled: message.enabled });
          return { ok: true, enabled: message.enabled };
        }
        if (message.type === "OPEN_ABOUT_PAGE") return { ok: true, tabId: 99 };
        throw new Error(`Unexpected message type: ${message.type}`);
      }
    },
    storage: {
      local: {
        async get() { return { commanderPoDockEnabled: false }; },
        async set(value) { localStorageWrites.push(value); return undefined; }
      },
      onChanged: { addListener() {} }
    }
  };

  const window = {
    confirm() { confirmationCalls += 1; return true; },
    setTimeout() { return 1; }
  };
  const navigator = {};
  const context = vm.createContext({
    document, browser, window, navigator, Intl, console,
    location: { search: "" }, URLSearchParams,
    setTimeout: window.setTimeout, clearTimeout() {}
  });
  vm.runInContext(source, context, { filename: "popup.js" });

  return {
    elements, commands, sent, tabMessages, localStorageWrites, permissionRequests, browser,
    setTabDelivery(value) { tabDelivery = value; },
    get confirmationCalls() { return confirmationCalls; }
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const app = makeHarness();
  await sleep(0);

  const commandList = app.elements.get("commandList");
  let nodes = commandList.querySelectorAll("details.command-node");
  assert.equal(nodes.length, 2, "each command should receive its own tree node");
  assert.ok(nodes.every((node) => !node.open), "command nodes should start collapsed");
  assert.ok(nodes[0].querySelector("summary"), "each node should have an expandable summary");
  assert.match(nodes[0].querySelector(".command-preview").textContent, /TREE ONE/);
  assert.equal(app.elements.get("treeToggleButton").textContent, "Expand all");

  await app.elements.get("treeToggleButton").click();
  nodes = commandList.querySelectorAll("details.command-node");
  assert.ok(nodes.every((node) => node.open), "Expand all should open every command node");
  assert.equal(app.elements.get("treeToggleButton").textContent, "Collapse all");

  await app.elements.get("treeToggleButton").click();
  nodes = commandList.querySelectorAll("details.command-node");
  assert.ok(nodes.every((node) => !node.open), "Collapse all should close every command node");

  nodes[0].open = true;
  await nodes[0].dispatch("toggle");
  await nodes[0].querySelector(".execute").click();

  nodes = commandList.querySelectorAll("details.command-node");
  assert.equal(app.confirmationCalls, 0, "Execute must not display a second confirmation dialog");
  assert.ok(nodes[0].open, "the executed command should stay expanded after the queue refresh");
  assert.ok(nodes[0].querySelector(".result"), "execution result should be shown inside the expanded node");
  assert.equal(nodes[0].querySelector(".result pre").textContent, "TREE EXECUTION OK");
  assert.ok(app.sent.some((message) => message.type === "EXECUTE_COMMAND" && message.id === "cmd-1"));
  assert.ok(app.permissionRequests.some((request) => request.data_collection?.includes("websiteContent")), "local shell execution must request Firefox website-content consent before native messaging");

  app.browser.permissions.request = async (details) => { app.permissionRequests.push(details); return false; };
  const deniedExecute = nodes[1].querySelector(".execute");
  await deniedExecute.click();
  assert.ok(!app.sent.some((message) => message.type === "EXECUTE_COMMAND" && message.id === "cmd-2"), "declining website-content consent must prevent native command execution");
  assert.ok(nodes[1].querySelector(".result").className.includes("error"), "permission denial is surfaced as an execution error");
  app.browser.permissions.request = async (details) => { app.permissionRequests.push(details); return true; };

  app.commands[0].lastResult.returncode = 17;
  app.commands[0].lastResult.stdout = "stdout operational";
  app.commands[0].lastResult.stderr = "stderr operational";
  const savedResult = app.commands[0].lastResult;
  const sendButton = nodes[0].querySelector(".send-result");
  assert.ok(sendButton, "each persisted result should expose Send beside Copy output");
  await sendButton.click();
  assert.equal(sendButton.textContent, "Submitted");
  assert.ok(app.permissionRequests.some((request) => request.data_collection?.includes("personalCommunications")), "sending the saved report to ChatGPT must request Firefox personal-communications consent");
  assert.equal(app.tabMessages.length, 1, "the report is handed to the privileged background relay");
  assert.equal(app.tabMessages[0].type, "SUBMIT_CHATGPT_MESSAGE");
  assert.equal(app.tabMessages[0].kind, "report");
  assert.match(app.tabMessages[0].payload, /COMMANDER PO — EXECUTION REPORT/);
  assert.match(app.tabMessages[0].payload, /Shell: Bash/);
  assert.match(app.tabMessages[0].payload, /Exit code: 17/);
  assert.match(app.tabMessages[0].payload, /Duration: 4 ms/);
  assert.match(app.tabMessages[0].payload, /STANDARD OUTPUT:\nstdout operational/);
  assert.match(app.tabMessages[0].payload, /STANDARD ERROR:\nstderr operational/);
  assert.equal(app.commands[0].lastResult, savedResult, "sending must not mutate the persisted result");

  app.setTabDelivery({ ok: true, submitted: false, error: "No user-message confirmation" });
  await sendButton.click();
  assert.equal(sendButton.textContent, "Send failed", "popup must reject a transport-level ok without submission confirmation");
  assert.match(sendButton.title, /No user-message confirmation/);
  app.setTabDelivery({ ok: true, submitted: true });

  app.setTabDelivery({ ok: false, submitted: false, error: "The active tab is not ChatGPT. Open a ChatGPT conversation and try again." });
  await sendButton.click();
  assert.equal(sendButton.textContent, "Send failed", "background rejects an unsupported active page visibly");
  assert.match(sendButton.title, /not ChatGPT/);
  app.setTabDelivery({ ok: false, submitted: false, error: "Could not reach the ChatGPT content script. Reload the ChatGPT tab and try again. (Receiving end does not exist)" });
  await sendButton.click();
  assert.equal(sendButton.textContent, "Send failed", "missing content script is reported by the background relay");
  assert.match(sendButton.title, /Reload the ChatGPT tab/);

  app.setTabDelivery({ ok: true, submitted: true, confirmedBy: "conversation-user-message" });
  const messageInput = app.elements.get("chatMessageInput");
  const directSendButton = app.elements.get("sendMessageButton");
  messageInput.value = "Buddy, explain what this command did.";
  await directSendButton.click();
  assert.equal(directSendButton.textContent, "Sent ✓", "direct composer reports success only after content-script confirmation");
  assert.equal(messageInput.value, "", "confirmed direct messages are cleared from the extension composer");
  const directDelivery = app.tabMessages.at(-1);
  assert.equal(directDelivery.type, "SUBMIT_CHATGPT_MESSAGE");
  assert.equal(directDelivery.kind, "message");
  assert.equal(directDelivery.payload, "Buddy, explain what this command did.");
  assert.ok(app.permissionRequests.filter((request) => request.data_collection?.includes("personalCommunications")).length >= 2, "direct message and report sends must both be consent-gated");

  app.browser.permissions.request = async (details) => { app.permissionRequests.push(details); return false; };
  messageInput.value = "This must not be sent without consent.";
  const sendsBeforeDecline = app.tabMessages.length;
  await directSendButton.click();
  assert.equal(app.tabMessages.length, sendsBeforeDecline, "declining personal-communications consent must prevent ChatGPT submission");
  assert.equal(messageInput.value, "This must not be sent without consent.", "declined message remains available in the extension composer");
  app.browser.permissions.request = async (details) => { app.permissionRequests.push(details); return true; };

  // This harness intentionally has no browser.tabs API. The toolbar popup and
  // embedded dock must use runtime messaging for tab operations.
  assert.equal(app.browser.tabs, undefined, "UI context must not depend on the privileged tabs API");
  await app.elements.get("dockToggleButton").click();
  assert.ok(app.localStorageWrites.some((value) => value.commanderPoDockEnabled === true), "pin control delegates the dock state to background.js");
  assert.doesNotMatch(source, /browser\.tabs/, "popup.js must not call browser.tabs directly");
  await app.elements.get("aboutButton").click();
  assert.ok(app.sent.some((message) => message.type === "OPEN_ABOUT_PAGE"), "top-bar About button asks background.js to open about.html");

  process.stdout.write("Commander Po popup smoke tests: command tree, execution persistence, report submission, direct ChatGPT message submission, dock pinning, About-page navigation, and saved-result preservation passed\n");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
