import test from "node:test";
import assert from "node:assert/strict";

import { DEFAULT_SETTINGS } from "../src/shared/default-settings.js";

test("default settings keep public-safe endpoint defaults without an API key", () => {
  assert.equal(DEFAULT_SETTINGS.apiBaseUrl, "https://ai.saurlax.com/v1");
  assert.equal(DEFAULT_SETTINGS.model, "kimi-k2.6");
  assert.ok(DEFAULT_SETTINGS.apiKey === "", "DEFAULT_SETTINGS.apiKey must not be hardcoded");
  assert.equal(DEFAULT_SETTINGS.targetLanguage, "简体中文");
  assert.equal(DEFAULT_SETTINGS.requestTimeoutMs, 120000);
});
