import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

test("project and extension are named test-plugin", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

  assert.equal(manifest.name, "test-plugin");
  assert.equal(manifest.action.default_title, "test-plugin");
  assert.equal(packageJson.name, "test-plugin");
});

test("public source files do not contain long sk-style API keys", () => {
  const matches = [];

  for (const file of walkPublicFiles(root)) {
    const content = fs.readFileSync(file, "utf8");
    if (/sk-[A-Za-z0-9]{20,}/.test(content)) {
      matches.push(path.relative(root, file).replace(/\\/g, "/"));
    }
  }

  assert.deepEqual(matches, []);
});

function* walkPublicFiles(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "dist" || entry.name === "node_modules") {
      continue;
    }
    if (entry.name === "AGENTS.md" || entry.name === "README.md") {
      continue;
    }

    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      yield* walkPublicFiles(fullPath);
    } else if (isTextFile(entry.name)) {
      yield fullPath;
    }
  }
}

function isTextFile(fileName) {
  return /\.(css|html|js|json|mjs|ps1|txt)$/i.test(fileName);
}
