#!/usr/bin/env node
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "..", "content.js"), "utf8");
const realNow = Date.now.bind(Date);
const FastDate = { now: () => realNow() * 20 };

class FakeEvent { constructor(type, options = {}) { this.type = type; Object.assign(this, options); } }
class FakeTextarea {
  constructor(value = "") { this.value = value; this.disabled = false; this.isConnected = true; this.parentElement = null; this.events = []; }
  getClientRects() { return [1]; }
  getAttribute() { return null; }
  matches() { return false; }
  closest(selector) { return selector === '[aria-hidden="true"]' ? null : (this.form || null); }
  focus() {}
  dispatchEvent(event) { this.events.push(event); }
}
class FakeContenteditable {
  constructor(value = "") { this.innerText = value; this.textContent = value; this.disabled = false; this.isConnected = true; this.parentElement = null; this.events = []; }
  getClientRects() { return [1]; }
  getAttribute() { return null; }
  matches() { return false; }
  closest(selector) { return selector === '[aria-hidden="true"]' ? null : (this.form || null); }
  focus() {}
  replaceChildren(node) { this.innerText = node.textContent; this.textContent = node.textContent; }
  dispatchEvent(event) { this.events.push(event); }
}
class FakeMessage {
  constructor(text) { this.innerText = text; this.textContent = text; this.isConnected = true; }
  getClientRects() { return [1]; }
}
class FakeButton {
  constructor(disabled = false) { this.disabled = disabled; this.isConnected = true; this.clicks = 0; }
  getClientRects() { return [1]; }
  getAttribute(name) { return name === "aria-disabled" && this.disabled ? "true" : null; }
}

function harness({ composer = "textarea", draft = "", buttonDisabled = false, confirm = true, confirmDelay = 0, existingMessage = null, renderMessage = (text) => text } = {}) {
  let listener;
  const input = composer === "textarea" ? new FakeTextarea(draft) : composer === "editable" ? new FakeContenteditable(draft) : null;
  const messages = existingMessage ? [new FakeMessage(existingMessage)] : [];
  const button = new FakeButton(buttonDisabled);
  let submissions = 0;
  const form = {
    querySelectorAll(selector) {
      const matchesSend = selector.includes("send-button") || selector.includes("type='submit'") || selector.includes('type="submit"') || selector.includes("aria-label") || selector.includes("title");
      return matchesSend && input && String(input.value ?? input.innerText ?? "").trim() ? [button] : [];
    }
  };
  if (input) { input.form = form; input.parentElement = form; }
  button.click = () => {
    button.clicks++;
    submissions++;
    const payload = String(input.value ?? input.innerText ?? "");
    if (confirm) {
      setTimeout(() => {
        messages.push(new FakeMessage(renderMessage(payload)));
        if (input instanceof FakeTextarea) input.value = "";
        if (input instanceof FakeContenteditable) { input.innerText = ""; input.textContent = ""; }
      }, confirmDelay);
    } else {
      if (input instanceof FakeTextarea) input.value = "";
      if (input instanceof FakeContenteditable) { input.innerText = ""; input.textContent = ""; }
    }
  };
  const document = {
    documentElement: {},
    querySelectorAll(selector) {
      if (selector === "pre") return [];
      if (selector.includes("data-message-author-role") || selector.includes("data-content-search-unit-key") || selector.includes("data-conversation-role") || selector.includes("data-role") || selector.includes("data-message-author")) return messages;
      if (input && (selector.includes("textarea") || selector.includes("contenteditable") || selector === "#prompt-textarea")) return [input];
      return [];
    },
    createTextNode(text) { return { textContent: text }; },
    execCommand() { return false; }
  };
  const browser = { runtime: { onMessage: { addListener(fn) { listener = fn; } }, sendMessage: async () => ({ ok: true }) } };
  class Observer { constructor() {} observe() {} }
  const window = { __commanderPoScannerInstalled: false, getComputedStyle: () => ({ display: "block", visibility: "visible", opacity: "1" }), setTimeout, clearTimeout };
  const context = vm.createContext({ window, document, browser, location: { href: "https://chatgpt.com/c/test" }, MutationObserver: Observer, HTMLTextAreaElement: FakeTextarea, HTMLInputElement: class {}, InputEvent: FakeEvent, Event: FakeEvent, console, setTimeout, clearTimeout, Date: FastDate, Set, Map });
  vm.runInContext(source, context, { filename: "content.js" });
  return {
    input,
    button,
    messages,
    get submissions() { return submissions; },
    send: (payload) => listener({ type: "COMMANDER_PO_SEND_RESULT", payload }),
    sendMessage: (payload) => listener({ type: "COMMANDER_PO_SEND_MESSAGE", payload })
  };
}

(async () => {
  const report = "COMMANDER PO — EXECUTION REPORT\nstdout operational\nstderr operational";

  const ok = harness();
  const success = await ok.send(report);
  assert.deepEqual({ ...success }, { ok: true, submitted: true, confirmedBy: "conversation-user-message" });
  assert.equal(ok.submissions, 1, "native Send activation occurs exactly once");
  assert.equal(ok.button.clicks, 1);
  assert.equal(ok.input.value, "", "composer may clear after accepted submission");
  assert.equal(ok.messages.length, 1, "a new user-authored message is visible");
  assert.equal(ok.input.events.some((event) => event.type === "input"), true);
  const duplicate = await ok.send(report);
  assert.equal(duplicate.submitted, true, "same-document repeat is recognized as already submitted");
  assert.equal(ok.submissions, 1, "repeat request does not submit a duplicate");

  const directMessage = harness();
  const directText = "Please explain the result and suggest the next diagnostic step.";
  const directResult = await directMessage.sendMessage(directText);
  assert.equal(directResult.submitted, true, "direct extension messages are actually submitted to ChatGPT");
  assert.equal(directMessage.submissions, 1, "direct message activates the real ChatGPT Send control");
  assert.equal(directMessage.messages[0].innerText, directText, "a matching user-authored message confirms delivery");
  await directMessage.sendMessage(directText);
  assert.equal(directMessage.submissions, 2, "users can intentionally send the same direct message again");

  const markdownMessage = harness({ renderMessage: () => "Hello there\n\nproject" });
  const markdownDelivery = await markdownMessage.sendMessage("**Hello there**\n\n[project](https://example.com)");
  assert.equal(markdownDelivery.submitted, true, "rendered Markdown messages can be confirmed without false failures");

  const editable = harness({ composer: "editable" });
  assert.equal((await editable.send(report)).submitted, true, "contenteditable is supported");
  assert.equal(editable.submissions, 1);

  const delayed = harness({ confirmDelay: 450 });
  assert.equal((await delayed.send(report)).submitted, true, "delayed conversation rendering is awaited");
  assert.equal(delayed.submissions, 1);

  const concurrent = harness({ confirmDelay: 250 });
  const concurrentResults = await Promise.all([concurrent.send(report), concurrent.send(report)]);
  assert.ok(concurrentResults.every((result) => result.submitted), "concurrent requests share one submission result");
  assert.equal(concurrent.submissions, 1, "simultaneous duplicate requests activate Send once");

  const draft = harness({ draft: "my unsent draft" });
  const draftResult = await draft.send(report);
  assert.equal(draftResult.ok, false);
  assert.match(draftResult.error, /draft/i);
  assert.equal(draft.input.value, "my unsent draft", "existing draft is preserved");
  assert.equal(draft.button.clicks, 0);

  const disabled = harness({ buttonDisabled: true });
  assert.equal((await disabled.send(report)).ok, false, "disabled Send control is rejected");
  assert.equal(disabled.input.value, report);
  assert.equal(disabled.button.clicks, 0);

  const missing = harness({ composer: "missing" });
  assert.match((await missing.send(report)).error, /composer/i);

  const noConfirmation = harness({ confirm: false });
  const uncertain = await noConfirmation.send(report);
  assert.equal(uncertain.ok, false, "composer clearing alone is not success");
  assert.equal(uncertain.uncertain, true);
  assert.equal(noConfirmation.submissions, 1);
  const retry = await noConfirmation.send(report);
  assert.equal(retry.ok, false, "uncertain result blocks automatic retry");
  assert.match(retry.error, /previous Send attempt/i);
  assert.equal(noConfirmation.submissions, 1, "uncertain retry cannot duplicate the message");

  const noDirectConfirmation = harness({ confirm: false });
  const directUncertain = await noDirectConfirmation.sendMessage("This direct message may have been submitted.");
  assert.equal(directUncertain.uncertain, true, "direct message failure after Send is reported as uncertain");
  const directRetry = await noDirectConfirmation.sendMessage("This direct message may have been submitted.");
  assert.equal(directRetry.uncertain, true, "uncertain direct-send retries are blocked until the user checks the conversation");
  assert.equal(noDirectConfirmation.submissions, 1, "an unconfirmed direct message is not automatically sent a second time");

  const preexisting = harness({ existingMessage: report });
  const alreadyThere = await preexisting.send(report);
  assert.equal(alreadyThere.submitted, true, "existing identical user message is detected");
  assert.equal(preexisting.submissions, 0, "existing message is not resent");

  assert.equal((await ok.send("")).ok, false, "empty payload is rejected");
  process.stdout.write("Commander Po 1.2.9 send-result smoke tests: textarea/contenteditable, actual user-message confirmation, delayed rendering, duplicate suppression, existing draft preservation, disabled/missing controls, uncertain-result retry protection, pre-existing report detection, and payload validation passed\n");
})().catch((error) => { console.error(error); process.exitCode = 1; });
