#!/usr/bin/env node
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));

assert.equal(manifest.manifest_version, 3, "Firefox MV3 manifest is used");
assert.equal(manifest.version, "1.2.10", "manifest version is the release version");
assert.ok(manifest.browser_specific_settings?.gecko?.id, "stable Gecko ID is declared");
assert.equal(manifest.browser_specific_settings.gecko.strict_min_version, "142.0", "built-in data consent support is required");
assert.equal(manifest.incognito, "not_allowed", "private browsing is excluded so private-page content is not persisted");
assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions.required, ["none"]);
assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions.optional, ["personalCommunications", "websiteContent"]);
assert.deepEqual(manifest.permissions, ["storage", "nativeMessaging", "clipboardWrite"], "only the three required API permissions are requested");
assert.ok(!manifest.permissions.includes("tabs"), "the broad tabs permission is not requested; ChatGPT host permissions scope tab URL access");
assert.deepEqual(manifest.host_permissions, ["https://chatgpt.com/*", "https://chat.openai.com/*"], "host access is limited to ChatGPT");
assert.ok(manifest.web_accessible_resources.some((group) => group.resources.length === 1 && group.resources.includes("popup.html") && group.matches.includes("https://chatgpt.com/*")), "only the dock iframe page is exposed to ChatGPT origins");

for (const file of ["popup.html", "popup.css", "popup.js", "about.html", "about.css", "privacy.html", "content.js", "background.js", "native-host/commander_po_host.py", "native-host/install.sh", "native-host/uninstall.sh"]) {
  assert.ok(fs.existsSync(path.join(root, file)), `required package file exists: ${file}`);
}

const html = fs.readFileSync(path.join(root, "popup.html"), "utf8");
assert.match(html, /id="aboutButton"/, "About button is located in the extension top bar");
const about = fs.readFileSync(path.join(root, "about.html"), "utf8");
assert.match(about, /Steven Christopher Lamer/, "dedicated About page names the developer");
assert.match(about, /https:\/\/lamersparky\.github\.io\/let-there-be-source\//, "About page uses the supplied project page");
assert.match(about, /mailto:dofsparky@atomicmail\.io/, "About page contains the developer email");
assert.match(about, /privacy\.html/, "About page links the privacy policy");
assert.match(fs.readFileSync(path.join(root, "background.js"), "utf8"), /OPEN_ABOUT_PAGE/, "About navigation is handled by the background script");

for (const page of ["popup.html", "about.html", "privacy.html"]) {
  const source = fs.readFileSync(path.join(root, page), "utf8");
  assert.doesNotMatch(source, /<script[^>]+src=["']https?:/i, `${page} does not load remote executable code`);
}

process.stdout.write("Commander Po Mozilla manifest smoke tests: MV3, Gecko ID, Firefox 142 minimum, private-window exclusion, optional personal-communications and website-content consent, narrow host permissions, tabs API rationale, dedicated About page, dock resources, local code, privacy link, and developer information passed\n");
