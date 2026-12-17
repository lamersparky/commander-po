#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "..", "content.js"), "utf8");

function makeHarness({ role = "assistant", dilResponse = false, initialText = "echo FIRST", copyReady = true, hiddenStaleStop = false, generating = false } = {}) {
  const sent = [];
  let observerCallback = null;
  let copyControlReady = copyReady;
  let generationActive = generating;
  const message = role ? {
    matches: () => false,
    getAttribute(name) {
      if (name === "data-message-author-role") return role;
      if (name === "data-message-id") return "test-message-1";
      return "";
    }
  } : null;
  const dilMessage = dilResponse ? {
    getAttribute(name) {
      if (name === "data-dil-message-id") return "dil-message-1";
      return "";
    }
  } : null;
  const copyButton = {
    innerText: "Copy code",
    textContent: "Copy code",
    getAttribute(name) {
      if (name === "aria-label") return "Copy code";
      if (name === "data-testid") return "copy-code-button";
      return "";
    }
  };
  const wrapper = {
    parentElement: message,
    querySelectorAll() { return copyControlReady ? [copyButton] : []; },
    matches: () => false
  };
  const pre = {
    isConnected: true,
    parentElement: wrapper,
    querySelector(selector) { return selector === "code" ? code : null; },
    querySelectorAll() { return []; }
  };
  const code = {
    className: "language-bash",
    parentElement: pre,
    innerText: initialText,
    textContent: initialText,
    closest(selector) {
      if (selector === "[data-message-author-role]") return message;
      if (selector === "[data-dil-response]") return dilMessage;
      if (selector === "[data-testid^='conversation-turn']") return message;
      return null;
    },
    getAttribute() { return ""; }
  };
  const staleStop = {
    isConnected: true,
    getClientRects: () => [],
    getAttribute: () => "stop-button"
  };
  const activeStop = {
    isConnected: true,
    getClientRects: () => [1],
    getAttribute: () => "stop-button"
  };
  const document = {
    title: "Commander Po test",
    documentElement: {},
    querySelectorAll(selector) {
      if (selector === "pre") return [pre];
      if (hiddenStaleStop && selector.includes("stop-button")) return [staleStop];
      if (generationActive && selector.includes("stop-button")) return [activeStop];
      return [];
    }
  };
  const window = {
    __commanderPoScannerInstalled: false,
    getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }),
    setTimeout,
    clearTimeout
  };
  class FakeMutationObserver {
    constructor(callback) { observerCallback = callback; }
    observe() {}
  }
  const browser = {
    runtime: {
      sendMessage(message) {
        sent.push(message);
        return Promise.resolve({ ok: true });
      }
    }
  };
  const context = vm.createContext({
    window, document, browser, location: { href: "https://chatgpt.com/c/test" },
    MutationObserver: FakeMutationObserver, console, setTimeout, clearTimeout
  });
  vm.runInContext(source, context, { filename: "content.js" });
  return {
    sent,
    code,
    triggerMutation() { observerCallback?.(); },
    setCopyReady(value) { copyControlReady = value; },
    setGenerating(value) { generationActive = value; }
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  // An active generation indicator blocks collection, but once it disappears
  // the scanner retries on its own; no additional DOM mutation is required.
  const open = makeHarness({ initialText: "echo SEALED", copyReady: false, generating: true });
  await sleep(1050);
  assert.equal(open.sent.length, 0, "actively generating block was collected");
  open.setGenerating(false);
  await sleep(500);
  assert.equal(open.sent.length, 1, "stable block was not collected after generation ended");
  assert.equal(open.sent[0].command, "echo SEALED");

  // An edit during the stability window restarts the check; only final contents
  // are sent, and later page mutations do not enqueue the same block again.
  const streaming = makeHarness({ initialText: "echo EARLY", copyReady: true });
  await sleep(350);
  streaming.code.innerText = "echo FINAL";
  streaming.code.textContent = "echo FINAL";
  streaming.triggerMutation();
  await sleep(1050);
  assert.equal(streaming.sent.length, 1);
  assert.equal(streaming.sent[0].command, "echo FINAL");
  streaming.triggerMutation();
  await sleep(100);
  assert.equal(streaming.sent.length, 1, "same block was collected more than once");

  // User-authored code must never be added to the assistant command queue.
  const userBlock = makeHarness({ role: "user", initialText: "echo USER_CODE", copyReady: true });
  await sleep(1050);
  assert.equal(userBlock.sent.length, 0, "user-authored block was collected");

  // Current ChatGPT DIL response roots identify assistant-authored messages
  // when the legacy data-message-author-role attribute is absent.
  const dilAssistant = makeHarness({ role: null, dilResponse: true, initialText: "printf 'DIL ASSISTANT OK\\n'" });
  await sleep(1050);
  assert.equal(dilAssistant.sent.length, 1, "DIL assistant response was not collected");
  assert.equal(dilAssistant.sent[0].role, "assistant");
  assert.equal(dilAssistant.sent[0].messageId, "dil-message-1");

  // A stale hidden stop-button node must not block sealed-block detection.
  const hiddenStop = makeHarness({ initialText: "echo HIDDEN_STOP_OK", copyReady: true, hiddenStaleStop: true });
  await sleep(1050);
  assert.equal(hiddenStop.sent.length, 1, "hidden stop control incorrectly blocked detection");

  process.stdout.write("Commander Po content scanner smoke tests: 5/5 passed\n");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
