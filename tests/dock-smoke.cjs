#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "..", "content.js"), "utf8");

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName.toLowerCase();
    this.style = {};
    this.children = [];
    this.attributes = {};
    this.isConnected = false;
    this.shadow = null;
  }
  append(...nodes) {
    for (const node of nodes) {
      this.children.push(node);
      node.parentElement = this;
      node.isConnected = this.isConnected;
    }
  }
  appendChild(node) { this.append(node); return node; }
  attachShadow() {
    this.shadow = {
      children: [],
      append: (...nodes) => this.shadow.children.push(...nodes),
      appendChild: (node) => { this.shadow.children.push(node); return node; }
    };
    return this.shadow;
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  remove() { this.isConnected = false; }
}

(async () => {
  const resizeListeners = new Map();
  let storageListener = null;
  let runtimeMessageListener = null;
  const documentClasses = new Set();
  const html = {
    classList: {
      add(value) { documentClasses.add(value); },
      remove(value) { documentClasses.delete(value); },
      contains(value) { return documentClasses.has(value); }
    },
    children: [],
    append(node) {
      this.children.push(node);
      node.isConnected = true;
      for (const child of node.children || []) child.isConnected = true;
    }
  };
  const appRoot = new FakeElement("div");
  appRoot.style = { width: "100vw", maxWidth: "100vw", minWidth: "auto", boxSizing: "content-box" };
  appRoot.isConnected = true;
  const body = { style: { width: "", marginRight: "8px", boxSizing: "content-box", overflowX: "" }, firstElementChild: appRoot };
  const document = {
    title: "Commander Po Dock Test",
    documentElement: html,
    body,
    createElement(tagName) { return new FakeElement(tagName); },
    querySelector(selector) { return selector === "#root" ? appRoot : null; },
    querySelectorAll(selector) { return selector === "pre" ? [] : []; }
  };
  const window = {
    __commanderPoScannerInstalled: false,
    innerWidth: 1440,
    addEventListener(type, callback) {
      const listeners = resizeListeners.get(type) || [];
      listeners.push(callback);
      resizeListeners.set(type, listeners);
    },
    getComputedStyle(element) { return { display: "block", visibility: "visible", opacity: "1", marginRight: element === document.body ? "8px" : "0px", paddingRight: "0px" }; },
    setTimeout,
    clearTimeout
  };
  const browser = {
    runtime: {
      getURL(pathname) { return `moz-extension://commander-po/${pathname}`; },
      onMessage: { addListener(callback) { runtimeMessageListener = callback; } },
      sendMessage: async () => ({ ok: true })
    },
    storage: {
      local: { get: async () => ({ commanderPoDockEnabled: true }) },
      onChanged: { addListener(callback) { storageListener = callback; } }
    }
  };
  class Observer { constructor() {} observe() {} }
  const context = vm.createContext({ window, document, browser, location: { href: "https://chatgpt.com/c/test" }, MutationObserver: Observer, console, setTimeout, clearTimeout });
  vm.runInContext(source, context, { filename: "content.js" });
  await new Promise((resolve) => setTimeout(resolve, 0));

  const host = html.children.find((node) => node.id === "commander-po-right-dock-host");
  assert.ok(host, "persisted pin preference creates the right-side dock");
  assert.equal(host.isConnected, true);
  assert.match(host.style.cssText, /position:fixed/);
  assert.match(host.style.cssText, /right:0/);
  assert.equal(host.shadow.children.length, 1, "dock contains one isolated extension iframe");
  assert.equal(host.shadow.children[0].src, "moz-extension://commander-po/popup.html?dock=1");
  assert.match(document.body.style.marginRight, /440px/, "desktop dock reserves actual width through the body's used width");
  assert.equal(document.body.style.width, "auto", "body returns to auto width so the right margin reduces its layout box");
  assert.equal(appRoot.style.width, "100%", "ChatGPT app root reflows to the contracted body width");
  assert.equal(document.body.style.paddingRight, undefined, "dock does not fake layout reservation with padding");
  assert.equal(documentClasses.has("commander-po-docked"), true);

  window.innerWidth = 600;
  for (const callback of resizeListeners.get("resize") || []) callback();
  assert.equal(document.body.style.marginRight, "8px", "narrow viewport restores the page margin for overlay mode");
  assert.equal(appRoot.style.width, "100vw", "narrow overlay restores the original app-root width");
  assert.equal(host.isConnected, true, "dock remains open as a narrow-screen overlay");

  window.innerWidth = 1440;
  for (const callback of resizeListeners.get("resize") || []) callback();
  assert.match(document.body.style.marginRight, /440px/, "desktop content reservation returns when viewport widens");

  storageListener({ commanderPoDockEnabled: { oldValue: true, newValue: false } }, "local");
  await new Promise((resolve) => setTimeout(resolve, 260));
  assert.equal(host.isConnected, false, "unpin removes the dock after its iframe can receive the acknowledgement");
  assert.equal(document.body.style.width, "", "unpin restores the original body width");
  assert.equal(document.body.style.marginRight, "8px", "unpin restores the original body margin");
  assert.equal(appRoot.style.width, "100vw", "unpin restores the exact original app-root width");
  assert.equal(document.body.style.boxSizing, "content-box", "unpin restores the original box sizing");
  assert.equal(documentClasses.has("commander-po-docked"), false);

  const explicitUnpin = runtimeMessageListener({ type: "COMMANDER_PO_SET_DOCK", enabled: false });
  assert.equal((await explicitUnpin).ok, true, "background can explicitly request dock teardown from the content script");
  process.stdout.write("Commander Po right-dock smoke tests: persistent pin, isolated popup iframe, real body-width contraction, app-shell reflow, narrow overlay, resize, storage and explicit unpin, and exact style restoration passed\n");
})().catch((error) => { console.error(error); process.exitCode = 1; });
