(() => {
  "use strict";

  // Firefox should inject this script once per ChatGPT document. The guard
  // also protects against accidental duplicate injection during development.
  if (window.__commanderPoScannerInstalled) return;
  window.__commanderPoScannerInstalled = true;

  const MAX_COMMAND_LENGTH = 16000;
  const SEND_RESULT_TYPE = "COMMANDER_PO_SEND_RESULT";
  const SEND_MESSAGE_TYPE = "COMMANDER_PO_SEND_MESSAGE";
  const DOCK_STORAGE_KEY = "commanderPoDockEnabled";
  const DOCK_WIDTH = 440;
  const MIN_CHATGPT_WIDTH = 720;
  const activeReportSubmissions = new Map();
  const attemptedReports = new Set();
  const completedReports = new Set();
  const uncertainDirectMessages = new Set();
  let dockHost = null;
  let originalBodyLayout = null;
  let pageShell = null;
  let originalPageShellLayout = null;
  let dockDisableTimer = null;

  function findPageShell() {
    return document.querySelector?.("#root") ||
      document.querySelector?.("#__next") ||
      document.querySelector?.("[data-testid='chatgpt-app']") ||
      document.body?.firstElementChild || null;
  }

  function captureInlineStyles(element, names) {
    if (!element?.style) return null;
    return Object.fromEntries(names.map((name) => [name, element.style[name] || ""]));
  }

  function restoreInlineStyles(element, saved) {
    if (!element?.style || !saved) return;
    for (const [name, value] of Object.entries(saved)) element.style[name] = value;
  }

  function restoreReservedLayout() {
    if (document.body && originalBodyLayout) {
      restoreInlineStyles(document.body, originalBodyLayout.inline);
    }
    if (pageShell && originalPageShellLayout) {
      restoreInlineStyles(pageShell, originalPageShellLayout);
    }
    pageShell = null;
    originalPageShellLayout = null;
    document.documentElement.classList.remove("commander-po-docked");
  }

  function applyRightDockLayout() {
    if (!dockHost?.isConnected || !document.body || !originalBodyLayout) return;
    const canReserveSpace = window.innerWidth >= DOCK_WIDTH + MIN_CHATGPT_WIDTH;
    if (!canReserveSpace) {
      restoreReservedLayout();
      return;
    }

    // A fixed panel alone overlays ChatGPT. Make the body an auto-sized block
    // with an additional right margin so its used width genuinely contracts.
    // The app shell then measures itself against this narrower containing box.
    document.body.style.boxSizing = "border-box";
    document.body.style.width = "auto";
    document.body.style.marginRight = `calc(${originalBodyLayout.computedMarginRight} + ${DOCK_WIDTH}px)`;
    document.body.style.overflowX = "hidden";

    const nextShell = findPageShell();
    if (nextShell !== pageShell) {
      if (pageShell && originalPageShellLayout) restoreInlineStyles(pageShell, originalPageShellLayout);
      pageShell = nextShell;
      originalPageShellLayout = captureInlineStyles(pageShell, ["width", "maxWidth", "minWidth", "boxSizing"]);
    }
    if (pageShell) {
      // Override viewport-sized app roots so their flex/grid descendants
      // reflow to the body's reduced layout width instead of sitting below
      // the fixed Commander Po panel.
      pageShell.style.boxSizing = "border-box";
      pageShell.style.width = "100%";
      pageShell.style.maxWidth = "100%";
      pageShell.style.minWidth = "0";
    }
    document.documentElement.classList.add("commander-po-docked");
  }

  function setRightDock(enabled) {
    if (!enabled) {
      if (dockDisableTimer) {
        clearTimeout(dockDisableTimer);
        dockDisableTimer = null;
      }
      dockHost?.remove();
      dockHost = null;
      restoreReservedLayout();
      originalBodyLayout = null;
      return;
    }

    if (dockDisableTimer) {
      clearTimeout(dockDisableTimer);
      dockDisableTimer = null;
    }
    if (dockHost?.isConnected) {
      applyRightDockLayout();
      return;
    }
    if (!document.body) return;

    originalBodyLayout = {
      inline: captureInlineStyles(document.body, ["width", "marginRight", "boxSizing", "overflowX"]),
      computedMarginRight: window.getComputedStyle?.(document.body)?.marginRight || "0px"
    };

    const host = document.createElement("div");
    host.id = "commander-po-right-dock-host";
    host.style.cssText = [
      "position:fixed",
      "top:0",
      "right:0",
      `width:min(${DOCK_WIDTH}px, 100vw)`,
      "height:100vh",
      "height:100dvh",
      "z-index:2147483647",
      "overflow:hidden",
      "background:#080b1d",
      "border-left:1px solid rgba(139,92,246,.55)",
      "box-shadow:-12px 0 34px rgba(0,0,0,.32)",
      "isolation:isolate"
    ].join(";");

    const shadow = host.attachShadow({ mode: "closed" });
    const frame = document.createElement("iframe");
    frame.title = "Commander Po — ChatGPT Command Desk";
    frame.src = `${browser.runtime.getURL("popup.html")}?dock=1`;
    frame.setAttribute("allow", "clipboard-write");
    frame.style.cssText = "display:block;width:100%;height:100%;border:0;background:#080b1d";
    shadow.append(frame);
    document.documentElement.append(host);
    dockHost = host;
    applyRightDockLayout();
  }

  window.addEventListener?.("resize", applyRightDockLayout, { passive: true });

  function isVisible(element) {
    if (!element || !element.isConnected) return false;
    const style = window.getComputedStyle ? window.getComputedStyle(element) : null;
    if (style && (style.display === "none" || style.visibility === "hidden" || Number(style.opacity || 1) === 0)) return false;
    return typeof element.getClientRects !== "function" || element.getClientRects().length > 0;
  }

  function normalizeMessageText(value) {
    return String(value ?? "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  }

  function composerText(element) {
    return normalizeMessageText(element?.value ?? element?.innerText ?? element?.textContent ?? "");
  }

  function findComposer() {
    // Mirror the more selective LamerTermGPT strategy: prefer ChatGPT's
    // identified composer, then newer ProseMirror/textbox layouts, and choose
    // the last visible candidate when a layout exposes more than one.
    const selectors = [
      "#prompt-textarea",
      "form[data-chatgpt-composer] [contenteditable='true'][role='textbox']",
      "textarea[data-testid*='prompt']",
      "div[contenteditable='true'][data-testid*='prompt']",
      "[contenteditable='true'][aria-label*='Message' i]",
      "[contenteditable='true'][role='textbox']",
      "textarea[placeholder]",
      "[contenteditable='true']",
      "textarea"
    ];
    for (const selector of selectors) {
      const candidates = Array.from(document.querySelectorAll(selector));
      const candidate = candidates.reverse().find((element) =>
        isVisible(element) && !element.closest?.('[aria-hidden="true"]') &&
        !element.matches?.('[readonly], [aria-readonly="true"]')
      );
      if (candidate) return candidate;
    }
    return null;
  }

  function findSendButton(composer) {
    const selectors = [
      'button[data-testid="send-button"]',
      'form[data-chatgpt-composer] button[type="submit"]',
      'button[type="submit"]',
      'button[aria-label="Send prompt" i]',
      'button[aria-label*="send" i]',
      'button[title*="send" i]',
      '[role="button"][aria-label*="send" i]'
    ];
    const roots = [];
    const form = composer.closest?.("form");
    if (form) roots.push(form);
    let ancestor = composer.parentElement;
    for (let depth = 0; ancestor && depth < 6; depth++, ancestor = ancestor.parentElement) {
      if (!roots.includes(ancestor)) roots.push(ancestor);
    }
    roots.push(document);

    for (const selector of selectors) {
      for (const root of roots) {
        for (const candidate of root.querySelectorAll?.(selector) || []) {
          if (isVisible(candidate) && !candidate.disabled && candidate.getAttribute?.("aria-disabled") !== "true") return candidate;
        }
      }
    }
    return null;
  }

  function userMessageNodes() {
    const selectors = [
      '[data-message-author-role="user"]',
      '[data-content-search-unit-key$=":user"]',
      '[data-conversation-role="user"]',
      '[data-role="user"]',
      '[data-message-author="user"]'
    ];
    const found = new Set();
    for (const selector of selectors) {
      for (const node of document.querySelectorAll(selector)) {
        if (isVisible(node)) found.add(node);
      }
    }
    return Array.from(found);
  }

  function messageContainsReport(node, report) {
    const visibleText = normalizeMessageText(node?.innerText ?? node?.textContent ?? "");
    const expectedText = normalizeMessageText(report)
      .replace(/```[^\n]*\n([\s\S]*?)```/g, "$1")
      .replace(/~~~[^\n]*\n([\s\S]*?)~~~/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\*\*([\s\S]+?)\*\*|__([\s\S]+?)__/g, (_match, a, b) => a ?? b)
      .replace(/\*([^*\n]+)\*|_([^_\n]+)_/g, (_match, a, b) => a ?? b)
      .replace(/~~([\s\S]+?)~~/g, "$1")
      .replace(/!?\[([^\]]*)\]\([^)]+\)/g, "$1")
      .replace(/^\s{0,3}#{1,6}\s+/gm, "")
      .replace(/^\s{0,3}>\s?/gm, "");
    return visibleText === normalizeMessageText(expectedText);
  }

  function findExistingReportMessage(report) {
    return userMessageNodes().some((node) => messageContainsReport(node, report));
  }

  function insertComposerText(composer, text) {
    composer.focus();
    if (composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement) {
      const prototype = composer instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      if (setter) setter.call(composer, text); else composer.value = text;
      composer.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      composer.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }

    // execCommand is deprecated but remains the most compatible way to make
    // contenteditable editors process an insertion as an editing transaction.
    // Fall back only if the editor did not accept the complete text.
    let inserted = false;
    try {
      if (typeof document.execCommand === "function") inserted = document.execCommand("insertText", false, text);
    } catch { /* Use the DOM fallback below. */ }
    if (!inserted || composerText(composer) !== normalizeMessageText(text)) {
      composer.replaceChildren(document.createTextNode(text));
      composer.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
  }

  async function submitChatMessage(messageText, { protectAgainstDuplicates = false } = {}) {
    if (typeof messageText !== "string" || !messageText.trim() || messageText.length > 100000) {
      return { ok: false, submitted: false, error: "Message is empty or exceeds the 100,000-character limit." };
    }
    const normalizedMessage = normalizeMessageText(messageText);
    if (!protectAgainstDuplicates && uncertainDirectMessages.has(normalizedMessage)) {
      return { ok: false, submitted: false, uncertain: true, error: "A previous Send attempt for this exact message could not be confirmed. Check the conversation before retrying; Commander Po will not risk sending a duplicate." };
    }
    if (protectAgainstDuplicates && completedReports.has(normalizedMessage)) {
      return { ok: true, submitted: true, duplicate: true, error: "This report was already confirmed in the conversation; no second message was sent." };
    }
    if (protectAgainstDuplicates && attemptedReports.has(normalizedMessage)) {
      return { ok: false, submitted: false, uncertain: true, error: "A previous Send attempt for this exact report has an unconfirmed outcome. Check the conversation before retrying; Commander Po will not risk sending a duplicate." };
    }
    if (protectAgainstDuplicates && findExistingReportMessage(messageText)) {
      completedReports.add(normalizedMessage);
      return { ok: true, submitted: true, duplicate: true, error: "This exact report is already present as a user message; no second message was sent." };
    }

    const composer = findComposer();
    if (!composer) return { ok: false, submitted: false, error: "ChatGPT message composer was not found. Open a conversation and try again." };
    if (composerText(composer)) {
      return { ok: false, submitted: false, error: "The ChatGPT composer already contains a draft. Send or clear it first; Commander Po did not change it." };
    }

    insertComposerText(composer, messageText);
    const insertedText = composerText(composer);
    if (insertedText !== normalizedMessage) {
      return { ok: false, submitted: false, error: "ChatGPT did not retain the complete message in its composer. The content was not submitted; inspect the draft before retrying." };
    }

    const buttonDeadline = Date.now() + 4000;
    let sendButton = null;
    while (Date.now() < buttonDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 75));
      sendButton = findSendButton(composer);
      if (sendButton) break;
    }
    if (!sendButton) {
      return { ok: false, submitted: false, error: "ChatGPT's Send button did not become available. The complete message remains in the composer; submit it manually when ready." };
    }
    if (composerText(composer) !== normalizedMessage) {
      return { ok: false, submitted: false, error: "The ChatGPT composer changed after insertion. The message was not submitted; please review the draft." };
    }

    // Re-check immediately before activation. The report is never appended to
    // an existing draft and only one native Send activation is attempted.
    if (sendButton.disabled || sendButton.getAttribute?.("aria-disabled") === "true") {
      return { ok: false, submitted: false, error: "ChatGPT's Send button is disabled. The message remains in the composer; submit it manually when ready." };
    }
    const baselineNodes = new Set(userMessageNodes());
    if (protectAgainstDuplicates) attemptedReports.add(normalizedMessage);
    else uncertainDirectMessages.add(normalizedMessage);
    try {
      sendButton.click();
    } catch (error) {
      if (protectAgainstDuplicates) attemptedReports.delete(normalizedMessage);
      else uncertainDirectMessages.delete(normalizedMessage);
      return { ok: false, submitted: false, error: `ChatGPT's Send control could not be activated: ${error?.message || error}. The message remains available for review.` };
    }

    // Composer clearing is only a UI transition, not acceptance. Success is
    // reported exclusively after a NEW user-authored conversation message
    // contains the complete report text.
    const confirmationDeadline = Date.now() + 12000;
    while (Date.now() < confirmationDeadline) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      for (const node of userMessageNodes()) {
        if (!baselineNodes.has(node) && messageContainsReport(node, messageText)) {
          if (protectAgainstDuplicates) completedReports.add(normalizedMessage);
          else uncertainDirectMessages.delete(normalizedMessage);
          return { ok: true, submitted: true, confirmedBy: "conversation-user-message" };
        }
      }
    }
    return {
      ok: false,
      submitted: false,
      uncertain: true,
      error: "ChatGPT's Send control was activated, but Commander Po could not verify a new user message containing the complete message. Check the conversation before retrying; the composer clearing alone is not treated as success."
    };
  }

  browser.runtime.onMessage?.addListener?.((message) => {
    if (message?.type === "COMMANDER_PO_SET_DOCK") {
      const enabled = message.enabled === true;
      if (enabled) {
        setRightDock(true);
      } else {
        // A dock iframe cannot remove itself before its click handler receives
        // the acknowledgement. Defer host teardown slightly after replying.
        if (dockDisableTimer) clearTimeout(dockDisableTimer);
        dockDisableTimer = setTimeout(() => {
          dockDisableTimer = null;
          setRightDock(false);
        }, 350);
      }
      return Promise.resolve({ ok: true, enabled });
    }
    if (message?.type !== SEND_RESULT_TYPE && message?.type !== SEND_MESSAGE_TYPE) return undefined;
    const payload = message.payload;
    if (typeof payload !== "string") return Promise.resolve({ ok: false, submitted: false, error: "Invalid message payload." });
    const protectAgainstDuplicates = message.type === SEND_RESULT_TYPE;
    const key = `${protectAgainstDuplicates ? "report" : "message"}:${normalizeMessageText(payload)}`;
    if (activeReportSubmissions.has(key)) return activeReportSubmissions.get(key);
    const operation = submitChatMessage(payload, { protectAgainstDuplicates }).finally(() => activeReportSubmissions.delete(key));
    activeReportSubmissions.set(key, operation);
    return operation;
  });

  Promise.resolve(browser.storage?.local?.get?.(DOCK_STORAGE_KEY)).then((data) => {
    if (data?.[DOCK_STORAGE_KEY] === true) setRightDock(true);
  }).catch(() => undefined);
  browser.storage?.onChanged?.addListener?.((changes, area) => {
    if (area !== "local" || !changes?.[DOCK_STORAGE_KEY]) return;
    const enabled = changes[DOCK_STORAGE_KEY].newValue === true;
    if (enabled) {
      setRightDock(true);
      return;
    }
    // An Unpin click originates inside the iframe that is about to be removed.
    // Briefly defer teardown so its background-message acknowledgement can
    // return and the UI can show the successful state change.
    if (dockDisableTimer) clearTimeout(dockDisableTimer);
    dockDisableTimer = setTimeout(() => {
      dockDisableTimer = null;
      setRightDock(false);
    }, 220);
  });
  const MAX_INLINE_LENGTH = 1800;
  const seen = new Set();
  const SHELL_LANGUAGES = new Set([
    "bash", "sh", "shell", "zsh", "fish", "terminal", "shell-session", "console"
  ]);
  const NON_SHELL_LANGUAGES = new Set([
    "javascript", "js", "typescript", "ts", "python", "py", "json", "html", "css",
    "xml", "yaml", "yml", "toml", "sql", "c", "cpp", "c++", "java", "rust",
    "go", "ruby", "php", "powershell", "ps1", "markdown", "md", "diff"
  ]);
  const COMMAND_START = /^(?:sudo|doas|apt|apt-get|dpkg|dnf|yum|pacman|zypper|snap|flatpak|cd|pwd|ls|find|grep|rg|awk|sed|cut|sort|uniq|head|tail|cat|less|more|file|stat|which|whereis|command|type|uname|lscpu|lsblk|lspci|lsusb|free|df|du|mount|umount|ps|top|htop|kill|pkill|pgrep|systemctl|journalctl|loginctl|service|ip|ss|ping|curl|wget|ssh|scp|rsync|tar|gzip|gunzip|unzip|zip|chmod|chown|touch|mkdir|rmdir|rm|cp|mv|ln|readlink|realpath|bash|sh|zsh|fish|source|export|env|printenv|set|unset|echo|printf|test|true|false|python(?:3(?:\.\d+)?)?|pip(?:3)?|uv|conda|git|gh|make|cmake|ninja|gcc|g\+\+|clang|clang\+\+|cargo|rustc|node|npm|npx|pnpm|yarn|pytest|ffmpeg|llama(?:-[\w-]+)?|comfy(?:ui)?|firefox|xrandr|grim|wl-copy|lamepaste)(?:\s|$)/i;

  function languageOf(node) {
    const source = [
      node.className || "",
      node.parentElement?.className || "",
      node.getAttribute?.("data-language") || "",
      node.parentElement?.getAttribute?.("data-language") || ""
    ].join(" ");
    const match = source.match(/(?:language-|lang-)([a-z0-9_+#.-]+)/i);
    return (match?.[1] || node.getAttribute?.("data-language") || node.parentElement?.getAttribute?.("data-language") || "").toLowerCase();
  }

  function normalizeCommand(raw) {
    return String(raw || "")
      .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "")
      .replace(/\r/g, "")
      .split("\n")
      .map((line) => line.replace(/^\s*\$\s+/, ""))
      .join("\n")
      .trim();
  }

  function firstExecutableLine(text) {
    return text.split("\n").map((line) => line.trim()).find((line) => line && !line.startsWith("#")) || "";
  }

  function looksLikeShellCompound(command, first) {
    // A bare shell keyword (for/if/while/etc.) is not an executable command.
    // Require recognizable syntax and a matching terminator before accepting it.
    if (/^\{/.test(first)) return /}\s*(?:\d*>\&\d+)?\s*$/.test(command);
    if (/^\(/.test(first)) return /\)\s*(?:\d*>\&\d+)?\s*$/.test(command);
    if (/^if\s+/i.test(first)) return /\bthen\b[\s\S]*\bfi\b/i.test(command);
    if (/^for\s+/i.test(first)) {
      const validHeader = /^for\s+(?:[A-Za-z_][A-Za-z0-9_]*\s+in\b|[A-Za-z_][A-Za-z0-9_]*\s*;|\(\()/i.test(first);
      return validHeader && /\bdo\b[\s\S]*\bdone\b/i.test(command);
    }
    if (/^(?:while|until)\s+/i.test(first)) return /\bdo\b[\s\S]*\bdone\b/i.test(command);
    if (/^case\s+/i.test(first)) return /\bin\b[\s\S]*\besac\b/i.test(command);
    if (/^select\s+/i.test(first)) return /\bin\b[\s\S]*\bdone\b/i.test(command);
    return false;
  }

  function looksLikeShell(text, language) {
    const lang = (language || "").toLowerCase();
    if (SHELL_LANGUAGES.has(lang)) return true;
    if (lang && NON_SHELL_LANGUAGES.has(lang)) return false;
    if (lang && !/^(?:text|plain|plaintext|code)$/.test(lang)) return false;

    const command = normalizeCommand(text);
    const first = firstExecutableLine(command);
    if (!first) return false;
    if (COMMAND_START.test(first) || looksLikeShellCompound(command, first)) return true;
    if (/^(?:\.\/|\.\.\/|\/usr\/bin\/env\s+)(?:[a-z0-9_.-]+)/i.test(first)) return true;
    if (/^[A-Za-z_][A-Za-z0-9_]*=\S+\s+(?:[A-Za-z0-9_.-]+)/.test(first)) return true;
    return false;
  }

  // Treat a code block as complete only after its text has remained stable
  // and ChatGPT is no longer generating. UI toolbar labels are diagnostic
  // only: they are not stable API and must never block command collection.
  const SEALED_STABILITY_MS = 900;
  const GENERATION_RETRY_MS = 250;
  const blockStates = new WeakMap();

  function isVisible(element) {
    if (!element || !element.isConnected) return false;
    const style = window.getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" &&
      Number(style.opacity || 1) !== 0 && element.getClientRects().length > 0;
  }

  function isChatGPTGenerating() {
    const selectors = [
      'button[data-testid="stop-button"]',
      'button[data-testid="stop-generating-button"]',
      '[data-testid="stop-button"]',
      '[data-is-streaming="true"]',
      '[data-streaming="true"]'
    ];
    for (const element of document.querySelectorAll(selectors.join(","))) {
      if (isVisible(element)) return true;
    }
    for (const button of document.querySelectorAll("button[aria-label], button[title]")) {
      const label = `${button.getAttribute("aria-label") || ""} ${button.getAttribute("title") || ""}`.trim();
      if (/^stop(?:\s+(?:generating|response|streaming))?$/i.test(label) && isVisible(button)) return true;
    }
    return false;
  }

  function hasCodeCopyControl(pre) {
    // ChatGPT has moved the code toolbar around in different layouts. Walk up
    // a few ancestors and look for a button explicitly identified as Copy code.
    let ancestor = pre.parentElement;
    for (let depth = 0; ancestor && depth < 7; depth += 1, ancestor = ancestor.parentElement) {
      const controls = ancestor.querySelectorAll?.("button, [role='button']") || [];
      for (const control of controls) {
        const identity = [
          control.getAttribute("data-testid") || "",
          control.getAttribute("aria-label") || "",
          control.getAttribute("title") || "",
          control.innerText || control.textContent || ""
        ].join(" ").toLowerCase();
        if (/copy[-_ ]?code|copy[-_ ]?block/.test(identity) ||
            (/copy/.test(identity) && /code|block/.test(identity))) return true;
      }
      // Do not accidentally accept the assistant message's general Copy action.
      if (ancestor.matches?.("[data-message-author-role], [data-testid^='conversation-turn']")) break;
    }
    return false;
  }

  function messageContext(node) {
    // Current ChatGPT DIL-rendered assistant messages use a response root
    // instead of the older data-message-author-role attribute. The DOM
    // inspected in the user's Firefox session exposes:
    //   [data-dil-response][data-dil-message-id="..."]
    // Treat that dedicated response root as an assistant-origin marker.
    // Explicit legacy role markers take precedence so user-authored code is
    // never reclassified as assistant content.
    const authorMessage = node.closest("[data-message-author-role]");
    if (authorMessage) {
      return {
        role: authorMessage.getAttribute("data-message-author-role") || "conversation",
        messageId: authorMessage.getAttribute("data-message-id") || ""
      };
    }

    const dilResponse = node.closest("[data-dil-response]");
    if (dilResponse) {
      return {
        role: "assistant",
        messageId: dilResponse.getAttribute("data-dil-message-id") || ""
      };
    }

    // Older ChatGPT layouts may wrap messages in a conversation-turn node.
    const turn = node.closest("[data-testid^='conversation-turn']");
    return {
      role: turn?.getAttribute("data-message-author-role") || "conversation",
      messageId: turn?.getAttribute("data-message-id") || turn?.getAttribute("data-testid") || ""
    };
  }

  function processCandidate(node) {
    const raw = node.innerText || node.textContent || "";
    if (!raw.trim() || raw.length > MAX_COMMAND_LENGTH) return false;

    const language = languageOf(node);
    const command = normalizeCommand(raw);
    if (!command || !looksLikeShell(command, language)) return false;

    const context = messageContext(node);
    // Commander Po collects commands written by the assistant, not code quoted
    // from the user's own prompt.
    if (context.role !== "assistant") return false;

    const fingerprint = `${context.messageId}|${command}`;
    if (seen.has(fingerprint)) return true;
    seen.add(fingerprint);
    if (seen.size > 2500) seen.delete(seen.values().next().value);

    browser.runtime.sendMessage({
      type: "COMMAND_DETECTED",
      command,
      language: language || "detected",
      role: context.role,
      pageUrl: location.href,
      pageTitle: document.title,
      messageId: context.messageId,
      source: "code block"
    }).catch(() => {});
    return true;
  }

  function inspectBlock(pre) {
    if (!pre?.isConnected) return;
    const code = pre.querySelector("code") || pre;
    const raw = code.innerText || code.textContent || "";
    if (!raw.trim() || raw.length > MAX_COMMAND_LENGTH) return;

    let state = blockStates.get(pre);
    if (!state) {
      state = { raw: "", timer: null, sealed: false };
      blockStates.set(pre, state);
    }
    if (state.sealed) return;

    if (state.raw !== raw) {
      state.raw = raw;
      if (state.timer !== null) window.clearTimeout(state.timer);
      state.timer = null;
    }
    if (state.timer !== null) return;

    // Always schedule a check. If generation is still active when the timer
    // fires, retry on a short interval; do not depend on a future DOM mutation.
    const checkSealed = () => {
      state.timer = null;
      if (!pre.isConnected) return;
      const current = code.innerText || code.textContent || "";
      if (current !== state.raw) {
        state.raw = current;
        inspectBlock(pre);
        return;
      }
      if (isChatGPTGenerating()) {
        // Recheck this same stable block without restarting its full debounce.
        state.timer = window.setTimeout(checkSealed, GENERATION_RETRY_MS);
        return;
      }

      // Text is stable and generation has ended. Mark once, then classify it.
      state.sealed = true;
      processCandidate(code);
    };
    state.timer = window.setTimeout(checkSealed, SEALED_STABILITY_MS);
  }

  function scan() {
    for (const pre of document.querySelectorAll("pre")) inspectBlock(pre);
  }

  // Scan existing blocks and observe both node changes and text-node edits.
  // characterData is essential: React often streams by mutating an existing
  // text node rather than inserting a new element.
  scan();
  const observer = new MutationObserver(() => scan());
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "data-testid", "data-is-streaming", "data-streaming", "aria-label",
      "title", "class", "style", "hidden", "disabled"
    ]
  });
})();
