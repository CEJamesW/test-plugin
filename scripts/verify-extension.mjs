import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const manifestPath = path.join(root, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

const requiredFiles = [
  "src/content/content-script.js",
  "src/content/dom-source.js",
  "src/background/service-worker.js",
  "src/background/llm-client.js",
  "src/background/message-handler.js",
  "src/options/options.html",
  "src/options/options.js",
  "src/options/options.css"
];

for (const file of requiredFiles) {
  const fullPath = path.join(root, file);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing required file: ${file}`);
  }
}

if (manifest.manifest_version !== 3) {
  throw new Error("manifest_version must be 3");
}

const matches = manifest.content_scripts?.[0]?.matches ?? [];
if (!matches.includes("http://*/*") || !matches.includes("https://*/*")) {
  throw new Error("content script must match all http and https pages");
}

for (const contentScript of manifest.content_scripts ?? []) {
  for (const scriptPath of contentScript.js ?? []) {
    const source = fs.readFileSync(path.join(root, scriptPath), "utf8");
    if (/^\s*(import|export)\s/m.test(source)) {
      throw new Error(`Manifest content script must be classic JavaScript: ${scriptPath}`);
    }
  }
}

if (!manifest.background?.service_worker) {
  throw new Error("background service worker is required");
}

console.log("Extension manifest and required files verified.");
