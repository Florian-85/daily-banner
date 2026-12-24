"use strict";
// The gallery page: every variant with its facts, and the banner of each day of a year.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildGallery } = require("../scripts/build-gallery.cjs");
const { loadScenes } = require("./lib/variants.cjs");

const build = t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "gallery-"));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  buildGallery(out, 2028);
  return { out, page: fs.readFileSync(path.join(out, "index.html"), "utf8") };
};

test("every variant is shown with its preview, author, tags and mascots", t => {
  const { out, page } = build(t);
  for (const [scene, { variants }] of Object.entries(loadScenes())) {
    for (const { id } of variants) {
      assert.ok(page.includes(`id="${scene}--${id}"`), `${scene}/${id}`);
      assert.ok(fs.existsSync(path.join(out, "variants", `${scene}--${id}.svg`)), `${scene}/${id}`);
    }
  }
  assert.match(page, /Works with: cat, stars/);
  assert.match(page, /by [^<]+/);
});

test("each day of the year has a banner the date picker can show", t => {
  const { out, page } = build(t);
  const days = JSON.parse(/const DAYS = (\{.*?\});/.exec(page)[1]);
  assert.equal(Object.keys(days).length, 366); // 2028 is a leap year
  assert.ok(days["2028-02-29"]);
  for (const file of new Set(Object.values(days))) assert.ok(fs.existsSync(path.join(out, file)), file);
  assert.notEqual(days["2028-12-25"], days["2028-02-10"]);
  assert.ok(new Set(Object.values(days)).size < 120, "identical banners share one file");
});

test("the same year gives the same page", t => {
  assert.equal(build(t).page, build(t).page);
});
