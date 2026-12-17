#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");

const popupHtml = fs.readFileSync(path.join(root, "popup.html"), "utf8");
const popupJs = fs.readFileSync(path.join(root, "popup.js"), "utf8");
const background = fs.readFileSync(path.join(root, "background.js"), "utf8");
const aboutHtml = fs.readFileSync(path.join(root, "about.html"), "utf8");

assert.match(popupHtml, /<header class="topbar">[\s\S]*?id="aboutButton"/, "About button is in the top bar");
assert.match(popupJs, /aboutButton\?\.addEventListener\("click", openAboutPage\)/, "top-bar button has an active click handler");
assert.match(popupJs, /type: "OPEN_ABOUT_PAGE"/, "click sends a request to the background script");
assert.match(background, /browser\.tabs\.create\(\{ url: browser\.runtime\.getURL\("about\.html"\) \}\)/, "background opens the dedicated extension About page in a new tab");
assert.match(aboutHtml, /Steven Christopher Lamer/, "About page identifies the developer");
assert.match(aboutHtml, /dofsparky@atomicmail\.io/, "About page displays the contact email");
assert.match(aboutHtml, /https:\/\/lamersparky\.github\.io\/let-there-be-source\//, "About page links the supplied project page");
assert.match(aboutHtml, /privacy\.html/, "About page links the privacy policy");

process.stdout.write("Commander Po About-page tests: top-bar placement, click handler, background tab navigation, developer name, project link, email, and privacy link passed\n");
