import http from "node:http";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import {
  buildLoadExtensionBlockedMessage,
  isLoadExtensionBlocked
} from "./chrome-extension-diagnostics.mjs";

const ROOT = process.cwd();
const HOST_ID = "test-plugin-root";
const EXTENSION_NAME = "test-plugin";

const chromePath = findChrome();
if (!chromePath) {
  throw new Error("Chrome executable was not found.");
}

const serverPort = await getFreePort();
const debugPort = await getFreePort();
const server = await startDemoServer(serverPort);
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "test-plugin-chrome-"));
const chromeLogPath = path.join(userDataDir, "chrome-debug.log");
let chromeProcess;
let primaryError;
let chromeOutput = "";

try {
  const extensionPath = fs.realpathSync(ROOT);
  const targetUrl = `http://127.0.0.1:${serverPort}/index.html`;
  console.log(`Loading extension from: ${extensionPath}`);

  chromeProcess = spawn(chromePath, [
    `--user-data-dir=${userDataDir}`,
    `--load-extension=${extensionPath}`,
    "--enable-unsafe-extension-debugging",
    `--remote-debugging-port=${debugPort}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-popup-blocking",
    "--disable-background-networking",
    "--disable-sync",
    "--disable-gpu",
    "--enable-logging=stderr",
    "--v=1",
    `--log-file=${chromeLogPath}`,
    "--window-size=1200,800",
    "--window-position=-32000,-32000",
    "about:blank"
  ], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  chromeProcess.stdout.on("data", (chunk) => {
    chromeOutput += chunk.toString();
  });
  chromeProcess.stderr.on("data", (chunk) => {
    chromeOutput += chunk.toString();
  });

  await waitForDebugPort(debugPort);
  await waitForLoadedExtension(debugPort, extensionPath);

  await createTarget(debugPort, targetUrl);
  const indexTarget = await waitForTarget(debugPort, (target) => target.url === targetUrl);
  await waitForDocumentReady(indexTarget.webSocketDebuggerUrl, "normal demo page");
  await assertPanelInjected(debugPort, indexTarget.webSocketDebuggerUrl, "normal demo page");

  await cdpEval(indexTarget.webSocketDebuggerUrl, "window.open('./popup.html', 'test-plugin-popup', 'popup,width=720,height=560')");

  const popupTarget = await waitForTarget(debugPort, (target) => target.url.includes("/popup.html"));
  await waitForDocumentReady(popupTarget.webSocketDebuggerUrl, "popup demo page");
  await assertPanelInjected(debugPort, popupTarget.webSocketDebuggerUrl, "popup demo page");

  console.log("Chrome extension smoke test passed: floating panel injected into normal and popup pages.");
} catch (error) {
  primaryError = error;
  throw error;
} finally {
  await terminateChromeProcess(chromeProcess);
  await new Promise((resolve) => server.close(resolve));
  try {
    await removeDirectoryWithRetry(userDataDir);
  } catch (cleanupError) {
    if (!primaryError) {
      throw cleanupError;
    }
    console.warn(`Cleanup warning: ${cleanupError.message}`);
  }
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    path.join(process.env.LOCALAPPDATA || "", "Google\\Chrome\\Application\\chrome.exe")
  ].filter(Boolean);

  return candidates.find((candidate) => fs.existsSync(candidate));
}

function startDemoServer(port) {
  const demoRoot = path.join(ROOT, "demo");
  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8"
  };

  const server = http.createServer((request, response) => {
    const url = new URL(request.url || "/", `http://127.0.0.1:${port}`);
    const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const safePath = path.normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
    const filePath = path.join(demoRoot, safePath);

    if (!filePath.startsWith(demoRoot) || !fs.existsSync(filePath)) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream"
    });
    fs.createReadStream(filePath).pipe(response);
  });

  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = address.port;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

async function waitForDebugPort(port) {
  await retry(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/version`);
    if (!response.ok) {
      throw new Error(`Debug endpoint returned HTTP ${response.status}`);
    }
  }, "Chrome DevTools endpoint did not become ready");
}

async function waitForTarget(port, predicate) {
  return retry(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await response.json();
    const target = targets.find((candidate) => candidate.type === "page" && predicate(candidate));
    if (!target) {
      throw new Error("Target not found yet");
    }
    return target;
  }, "Expected Chrome target did not appear");
}

async function waitForLoadedExtension(debugPort, extensionPath) {
  return retry(async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
    const targets = await response.json();
    const extensionTargets = targets.filter((target) => target.url?.startsWith("chrome-extension://"));
    const seen = [];

    for (const target of extensionTargets) {
      try {
        const raw = await cdpEval(
          target.webSocketDebuggerUrl,
          `JSON.stringify({ id: chrome.runtime.id, name: chrome.runtime.getManifest().name })`
        );
        const extension = JSON.parse(raw);
        seen.push(extension);
        if (extension.name === EXTENSION_NAME) {
          return extension;
        }
      } catch (error) {
        seen.push({ url: target.url, error: error.message });
      }
    }

    const chromeLog = readChromeLog();
    if (isLoadExtensionBlocked(chromeLog)) {
      throw new Error(buildLoadExtensionBlockedMessage({ chromePath, extensionPath }));
    }

    throw new Error(`Target extension not found. Seen: ${JSON.stringify(seen)}. Chrome log: ${chromeLog}`);
  }, "Target extension target did not appear");
}

function readChromeLog() {
  const fileContent = fs.existsSync(chromeLogPath) ? fs.readFileSync(chromeLogPath, "utf8") : "";
  const content = `${chromeOutput}\n${fileContent}`;
  const filtered = content
    .split(/\r?\n/)
    .filter((line) => /extension|manifest|test-plugin|error/i.test(line))
    .slice(-20)
    .join(" | ")
    .slice(0, 2000);
  return filtered || "no matching Chrome log lines";
}

async function createTarget(port, url) {
  const response = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, {
    method: "PUT"
  });
  if (!response.ok) {
    throw new Error(`Could not create Chrome target: HTTP ${response.status}`);
  }
}

async function assertPanelInjected(debugPort, webSocketDebuggerUrl, label) {
  try {
    await retry(async () => {
      const result = await cdpEval(
        webSocketDebuggerUrl,
        `Boolean(document.getElementById('${HOST_ID}')?.shadowRoot?.querySelector('.panel'))`
      );

      if (result !== true) {
        throw new Error(`Panel missing in ${label}`);
      }
    }, `Panel was not injected into ${label}`);
  } catch (error) {
    throw new Error(`${await buildInjectionFailureMessage(debugPort, webSocketDebuggerUrl, label)}\nLast error: ${error.message}`);
  }
}

async function waitForDocumentReady(webSocketDebuggerUrl, label) {
  await retry(async () => {
    const state = await cdpEval(webSocketDebuggerUrl, "document.readyState");
    if (state !== "interactive" && state !== "complete") {
      throw new Error(`${label} is still ${state}`);
    }
  }, `${label} did not finish loading`);
}

function cdpEval(webSocketDebuggerUrl, expression) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(webSocketDebuggerUrl);
    const id = 1;
    const timeout = setTimeout(() => {
      socket.close();
      reject(new Error("CDP evaluation timed out"));
    }, 5000);

    socket.addEventListener("open", () => {
      socket.send(JSON.stringify({
        id,
        method: "Runtime.evaluate",
        params: {
          expression,
          awaitPromise: true,
          returnByValue: true
        }
      }));
    });

    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== id) {
        return;
      }
      clearTimeout(timeout);
      socket.close();

      if (message.error) {
        reject(new Error(message.error.message));
        return;
      }

      if (message.result?.exceptionDetails) {
        reject(new Error(message.result.exceptionDetails.text || "CDP expression failed"));
        return;
      }

      resolve(message.result?.result?.value);
    });

    socket.addEventListener("error", () => {
      clearTimeout(timeout);
      reject(new Error("CDP WebSocket error"));
    });
  });
}

async function retry(callback, finalMessage) {
  const startedAt = Date.now();
  let lastError;

  while (Date.now() - startedAt < 15000) {
    try {
      return await callback();
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  throw new Error(`${finalMessage}: ${lastError?.message || "unknown error"}`);
}

async function buildInjectionFailureMessage(debugPort, webSocketDebuggerUrl, label) {
  const version = await fetch(`http://127.0.0.1:${debugPort}/json/version`)
    .then((response) => response.json())
    .catch((error) => ({ error: error.message }));
  const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`)
    .then((response) => response.json())
    .catch((error) => [{ error: error.message }]);
  const pageState = await cdpEval(webSocketDebuggerUrl, `JSON.stringify({
    href: location.href,
    title: document.title,
    readyState: document.readyState,
    hostExists: Boolean(document.getElementById('${HOST_ID}')),
    bodyText: document.body?.innerText?.slice(0, 120) || ""
  })`)
    .then((value) => JSON.parse(value))
    .catch((error) => ({ error: error.message }));

  const compactTargets = targets.map((target) => ({
    type: target.type,
    url: target.url,
    title: target.title
  }));

  return [
    `Panel was not injected into ${label}`,
    `Chrome: ${JSON.stringify(version)}`,
    `Page: ${JSON.stringify(pageState)}`,
    `Targets: ${JSON.stringify(compactTargets)}`
  ].join("\n");
}

async function terminateChromeProcess(processRef) {
  if (!processRef || processRef.exitCode !== null) {
    return;
  }

  if (process.platform === "win32") {
    await new Promise((resolve) => {
      const killer = spawn("taskkill.exe", ["/PID", String(processRef.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true
      });
      killer.on("exit", resolve);
      killer.on("error", resolve);
    });
  } else {
    processRef.kill("SIGTERM");
  }

  await waitForProcessExit(processRef, 5000);
}

function waitForProcessExit(processRef, timeoutMs) {
  if (!processRef || processRef.exitCode !== null) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    processRef.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function removeDirectoryWithRetry(directoryPath) {
  let lastError;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      fs.rmSync(directoryPath, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }

  throw lastError;
}
