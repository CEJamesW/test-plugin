import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("manifest content scripts are classic scripts without ESM syntax", () => {
  const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));

  for (const contentScript of manifest.content_scripts ?? []) {
    for (const scriptPath of contentScript.js ?? []) {
      const source = fs.readFileSync(scriptPath, "utf8");
      assert.doesNotMatch(source, /^\s*import\s/m, `${scriptPath} must not use static import`);
      assert.doesNotMatch(source, /^\s*export\s/m, `${scriptPath} must not use export`);
    }
  }
});
