import test from "node:test";
import assert from "node:assert/strict";

import { createMessageHandler } from "../src/background/message-handler.js";

test("message handler ignores unrelated messages", async () => {
  const handler = createMessageHandler({
    loadConfig: async () => ({}),
    translateDomHtml: async () => ({ ok: true, translation: "unused" }),
    openOptionsPage: async () => {}
  });

  assert.equal(await handler({ type: "OTHER" }), undefined);
});

test("message handler opens the extension options page on request", async () => {
  let opened = false;
  const handler = createMessageHandler({
    loadConfig: async () => ({}),
    translateDomHtml: async () => ({ ok: true, translation: "unused" }),
    openOptionsPage: async () => {
      opened = true;
    }
  });

  const result = await handler({ type: "OPEN_OPTIONS" });

  assert.equal(opened, true);
  assert.deepEqual(result, { ok: true });
});

test("message handler returns CONFIG_REQUIRED when settings are incomplete", async () => {
  const handler = createMessageHandler({
    loadConfig: async () => ({ apiBaseUrl: "", apiKey: "", model: "" }),
    translateDomHtml: async () => ({ ok: true, translation: "unused" }),
    openOptionsPage: async () => {}
  });

  const result = await handler({
    type: "TRANSLATE_DOM_HTML",
    payload: {
      html: "<html></html>",
      url: "https://example.com",
      title: "Example"
    }
  });

  assert.deepEqual(result, {
    ok: false,
    code: "CONFIG_REQUIRED",
    message: "Open the extension settings and configure Base URL, API key, and model first."
  });
});

test("message handler delegates valid translation requests", async () => {
  const handler = createMessageHandler({
    loadConfig: async () => ({
      apiBaseUrl: "https://api.example.com/v1",
      apiKey: "sk-test",
      model: "demo-model"
    }),
    translateDomHtml: async (config, payload) => ({
      ok: true,
      translation: `${config.model}:${payload.title}`
    }),
    openOptionsPage: async () => {}
  });

  const result = await handler({
    type: "TRANSLATE_DOM_HTML",
    payload: {
      html: "<html></html>",
      url: "https://example.com",
      title: "Example"
    }
  });

  assert.deepEqual(result, {
    ok: true,
    translation: "demo-model:Example"
  });
});
