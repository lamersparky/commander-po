#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "..", "background.js"), "utf8");

(async () => {
  let onMessage;
  let onInstalled;
  let activeTab = { id: 17, url: "https://chatgpt.com/c/test" };
  let permissionGranted = true;
  const tabMessages = [];
  const createdTabs = [];
  const store = {};
  const storageChanges = [];
  const browser = {
    runtime: {
      getURL(pathname = "") { return `moz-extension://commander-po/${pathname}`; },
      onInstalled: { addListener(fn) { onInstalled = fn; } },
      onMessage: { addListener(fn) { onMessage = fn; } },
      async sendNativeMessage() { return { ok: true }; }
    },
    tabs: {
      async query(options) {
        assert.equal(options.active, true);
        assert.equal(options.currentWindow, true);
        return activeTab ? [activeTab] : [];
      },
      async sendMessage(tabId, message) {
        tabMessages.push({ tabId, message });
        if (message.type === "COMMANDER_PO_SET_DOCK") return { ok: true, enabled: message.enabled };
        return { ok: true, submitted: true, confirmedBy: "conversation-user-message" };
      },
      async create(details) {
        createdTabs.push(details);
        return { id: 99, ...details };
      }
    },
    permissions: {
      async contains(request) {
        assert.equal(request.data_collection[0], "personalCommunications");
        assert.equal(request.data_collection.length, 1);
        return permissionGranted;
      }
    },
    storage: {
      local: {
        async get(key) { return { [key]: store[key] }; },
        async set(values) {
          for (const [key, value] of Object.entries(values)) {
            const oldValue = store[key];
            store[key] = value;
            storageChanges.push({ key, oldValue, newValue: value });
          }
        }
      }
    },
    action: { async setBadgeText() {}, async setBadgeBackgroundColor() {} }
  };
  const context = vm.createContext({ browser, URL, Date, crypto: { randomUUID: () => "test-id" } });
  vm.runInContext(source, context, { filename: "background.js" });
  assert.equal(typeof onMessage, "function", "background message listener is installed");
  assert.equal(typeof onInstalled, "function", "install listener is installed");

  const extensionSender = { url: "moz-extension://commander-po/popup.html?dock=1" };
  const pageSender = { url: "https://chatgpt.com/c/test" };

  const tabsApi = browser.tabs;
  browser.tabs = undefined;
  const missingTabs = await onMessage({ type: "SUBMIT_CHATGPT_MESSAGE", kind: "message", payload: "No tabs API" }, extensionSender);
  assert.match(missingTabs.error, /Tabs API/i, "missing tabs permission is converted to an actionable error rather than a TypeError");
  browser.tabs = tabsApi;

  const pinned = await onMessage({ type: "SET_DOCK_PINNED", enabled: true }, extensionSender);
  assert.deepEqual({ ...pinned }, { ok: true, enabled: true }, "dock iframe can pin through its background bridge");
  assert.equal(store.commanderPoDockEnabled, true);
  assert.deepEqual({ ...tabMessages[0].message }, { type: "COMMANDER_PO_SET_DOCK", enabled: true }, "background explicitly tells the ChatGPT content script to create the dock");

  const about = await onMessage({ type: "OPEN_ABOUT_PAGE" }, extensionSender);
  assert.deepEqual({ ...about }, { ok: true, tabId: 99 }, "About opens in a dedicated extension tab");
  assert.deepEqual({ ...createdTabs[0] }, { url: "moz-extension://commander-po/about.html" });

  const direct = await onMessage({ type: "SUBMIT_CHATGPT_MESSAGE", kind: "message", payload: "Hello from Commander Po" }, extensionSender);
  assert.equal(direct.submitted, true, "direct message is relayed to the ChatGPT content script");
  assert.equal(tabMessages[1].tabId, 17);
  assert.deepEqual({ ...tabMessages[1].message }, {
    type: "COMMANDER_PO_SEND_MESSAGE",
    payload: "Hello from Commander Po"
  });

  const report = await onMessage({ type: "SUBMIT_CHATGPT_MESSAGE", kind: "report", payload: "Execution report" }, extensionSender);
  assert.equal(report.submitted, true);
  assert.equal(tabMessages[2].message.type, "COMMANDER_PO_SEND_RESULT", "execution reports use the same actual-submit path");

  permissionGranted = false;
  const denied = await onMessage({ type: "SUBMIT_CHATGPT_MESSAGE", kind: "message", payload: "Must not leave" }, extensionSender);
  assert.equal(denied.ok, false, "background independently enforces the optional data permission");
  assert.equal(tabMessages.length, 3, "no ChatGPT send occurs without consent");
  permissionGranted = true;

  activeTab = { id: 18, url: "https://example.com/" };
  const wrongTab = await onMessage({ type: "SUBMIT_CHATGPT_MESSAGE", kind: "message", payload: "Wrong page" }, extensionSender);
  assert.match(wrongTab.error, /not ChatGPT/);
  assert.equal(tabMessages.length, 3, "non-ChatGPT tabs are never sent content");

  activeTab = { id: 17, url: "https://chatgpt.com/c/test" };
  const unpinned = await onMessage({ type: "SET_DOCK_PINNED", enabled: false }, extensionSender);
  assert.deepEqual({ ...unpinned }, { ok: true, enabled: false });
  assert.equal(store.commanderPoDockEnabled, false, "unpin clears the persisted preference");
  assert.deepEqual({ ...tabMessages[3].message }, { type: "COMMANDER_PO_SET_DOCK", enabled: false }, "background explicitly tells the content script to remove the dock");

  const untrusted = await onMessage({ type: "SUBMIT_CHATGPT_MESSAGE", kind: "message", payload: "Spoof" }, pageSender);
  assert.equal(untrusted.ok, false, "web content cannot invoke the privileged ChatGPT relay");

  process.stdout.write("Commander Po background relay tests: tabs API guard, About tab, explicit dock pin/unpin relay, active-tab validation, direct-message/report routing, consent enforcement, and untrusted-source rejection passed\n");
})().catch((error) => { console.error(error); process.exitCode = 1; });
