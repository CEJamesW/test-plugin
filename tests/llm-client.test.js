import test from "node:test";
import assert from "node:assert/strict";

import {
  buildChatCompletionsRequest,
  splitPageContext,
  normalizeConfig,
  parseChatCompletionsResponse,
  translateDomHtml
} from "../src/background/llm-client.js";

test("normalizeConfig rejects missing API configuration", () => {
  assert.throws(
    () => normalizeConfig({ apiBaseUrl: "", apiKey: "", model: "" }),
    /CONFIG_REQUIRED/
  );
});

test("buildChatCompletionsRequest creates an OpenAI-compatible page-solving request", () => {
  const request = buildChatCompletionsRequest(
    {
      apiBaseUrl: "https://api.example.com/v1/",
      apiKey: "sk-test",
      model: "demo-model",
      targetLanguage: "简体中文"
    },
    {
      html: "<html><body><h1>Hello</h1></body></html>",
      url: "https://example.com",
      title: "Example"
    }
  );

  assert.equal(request.url, "https://api.example.com/v1/chat/completions");
  assert.equal(request.options.method, "POST");
  assert.equal(request.options.headers.Authorization, "Bearer sk-test");
  assert.equal(request.options.headers["Content-Type"], "application/json");

  const body = JSON.parse(request.options.body);
  assert.equal(body.model, "demo-model");
  assert.equal(body.temperature, 0.2);
  assert.equal(body.messages[0].role, "system");
  assert.equal(body.messages[1].role, "user");
  assert.match(body.messages[1].content, /回答语言：简体中文/);
  assert.match(body.messages[1].content, /完成题目/);
  assert.match(body.messages[1].content, /Hello/);
  assert.doesNotMatch(body.messages[1].content, /<html>/);
});

test("splitPageContext chunks long context by a deterministic character budget", () => {
  const chunks = splitPageContext("甲".repeat(10) + "\n" + "乙".repeat(10), 12);

  assert.deepEqual(chunks, ["甲".repeat(10), "乙".repeat(10)]);
});

test("translateDomHtml summarizes chunks before final answer when context is too long", async () => {
  const calls = [];
  const fetcher = async (_url, requestOptions) => {
    const body = JSON.parse(requestOptions.body);
    calls.push(body.messages[1].content);

    return {
      ok: true,
      status: 200,
      async json() {
        return {
          choices: [
            {
              message: {
                content: calls.length <= 2 ? `保留信息${calls.length}` : "最终答案"
              }
            }
          ]
        };
      }
    };
  };

  const result = await translateDomHtml(
    {
      apiBaseUrl: "https://api.example.com/v1",
      apiKey: "sk-test",
      model: "demo-model",
      targetLanguage: "简体中文"
    },
    {
      html: `${"甲".repeat(40)}\n${"乙".repeat(40)}`,
      url: "https://example.com",
      title: "Example"
    },
    {
      fetcher,
      maxDirectChars: 32,
      chunkChars: 48
    }
  );

  assert.deepEqual(result, {
    ok: true,
    translation: "最终答案"
  });
  assert.equal(calls.length, 3);
  assert.match(calls[0], /第 1\/2 段/);
  assert.match(calls[1], /第 2\/2 段/);
  assert.match(calls[2], /保留信息1/);
  assert.match(calls[2], /保留信息2/);
});

test("parseChatCompletionsResponse extracts translated text", async () => {
  const response = {
    ok: true,
    status: 200,
    async json() {
      return {
        choices: [
          {
            message: {
              content: "你好"
            }
          }
        ]
      };
    }
  };

  assert.equal(await parseChatCompletionsResponse(response), "你好");
});

test("translateDomHtml maps API failures into user-facing errors", async () => {
  const fetcher = async () => ({
    ok: false,
    status: 401,
    async text() {
      return "Unauthorized";
    }
  });

  const result = await translateDomHtml(
    {
      apiBaseUrl: "https://api.example.com/v1",
      apiKey: "sk-test",
      model: "demo-model"
    },
    {
      html: "<html></html>",
      url: "https://example.com",
      title: "Example"
    },
    { fetcher }
  );

  assert.deepEqual(result, {
    ok: false,
    code: "API_ERROR",
    message: "Model API returned HTTP 401: Unauthorized"
  });
});
