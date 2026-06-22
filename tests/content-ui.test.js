import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync("src/content/content-script.js", "utf8");

test("floating panel keeps only translate button and output box controls", () => {
  assert.match(source, /data-action="translate"/);
  assert.match(source, /<textarea[\s\S]*class="output"/);
  assert.doesNotMatch(source, /data-action="copy"/);
  assert.doesNotMatch(source, /data-action="clear"/);
  assert.doesNotMatch(source, /data-action="minimize"/);
  assert.doesNotMatch(source, /data-action="options"/);
});

test("primary action button uses a subtle white gray style", () => {
  assert.match(source, /\.primary\s*\{[\s\S]*background: #f8fafc;[\s\S]*border-color: #cbd5e1;[\s\S]*color: #334155;/);
  assert.match(source, /\.primary:hover\s*\{[\s\S]*background: #f1f5f9;/);
  assert.doesNotMatch(source, /#2f6f5e/);
  assert.doesNotMatch(source, /#255b4d/);
});

test("floating panel is draggable from the whole panel", () => {
  assert.match(source, /enableDrag\(panel\)/);
  assert.doesNotMatch(source, /enableDrag\(panel,\s*header\)/);
});

test("floating panel keeps itself above page overlays", () => {
  assert.match(source, /const TOP_LAYER_Z_INDEX = 2147483647/);
  assert.match(source, /setHostStyle\(host\)/);
  assert.match(source, /style\.setProperty\("z-index", String\(TOP_LAYER_Z_INDEX\), "important"\)/);
  assert.match(source, /keepHostLast\(host\)/);
  assert.match(source, /new MutationObserver/);
  assert.match(source, /document\.documentElement\.append\(host\)/);
});
