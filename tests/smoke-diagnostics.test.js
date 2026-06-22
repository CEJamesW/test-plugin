import test from "node:test";
import assert from "node:assert/strict";

import {
  buildLoadExtensionBlockedMessage,
  isLoadExtensionBlocked
} from "../scripts/chrome-extension-diagnostics.mjs";

test("isLoadExtensionBlocked detects branded Chrome refusing extension flags", () => {
  const log = [
    "[123:456:0622/164038.122:WARNING:chrome\\browser\\extensions\\extension_service.cc:418]",
    "--load-extension is not allowed in Google Chrome, ignoring."
  ].join(" ");

  assert.equal(isLoadExtensionBlocked(log), true);
});

test("buildLoadExtensionBlockedMessage explains how to rerun with a compatible browser", () => {
  const message = buildLoadExtensionBlockedMessage({
    chromePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    extensionPath: "D:\\Programs\\test-plugin"
  });

  assert.match(message, /Chrome rejected --load-extension/);
  assert.match(message, /CHROME_PATH/);
  assert.match(message, /Chrome for Testing|Chromium/);
});
