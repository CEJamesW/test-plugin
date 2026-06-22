export function isLoadExtensionBlocked(logText) {
  return /--load-extension is not allowed in Google Chrome, ignoring\./i.test(logText || "");
}

export function buildLoadExtensionBlockedMessage({ chromePath, extensionPath }) {
  return [
    "Chrome rejected --load-extension, so this automated smoke test cannot load the unpacked extension with the current browser executable.",
    `Chrome path: ${chromePath}`,
    `Extension path: ${extensionPath}`,
    "Use Chrome for Testing or Chromium and rerun with CHROME_PATH pointing to that executable.",
    "Example: $env:CHROME_PATH='C:\\path\\to\\chrome.exe'; npm run smoke:chrome"
  ].join("\n");
}
