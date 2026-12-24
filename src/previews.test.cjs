"use strict";
// The previews a reviewer looks at: every variant on a fixed set of difficult configurations.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildPreviews } = require("../scripts/build-previews.cjs");
const { THEME_NAMES } = require("./lib/palette.cjs");
const { loadScenes } = require("./lib/variants.cjs");

test("every variant is drawn for each case, language and theme, and listed in the page", t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "previews-"));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const written = buildPreviews(out);
  const variants = Object.entries(loadScenes()).flatMap(([scene, { variants }]) => variants.map(({ id }) => `${scene}/${id}`));
  assert.equal(written.length, variants.length * 4 * 2 * THEME_NAMES.length);
  assert.equal(new Set(written).size, written.length);
  const page = fs.readFileSync(path.join(out, "index.html"), "utf8");
  for (const file of written) {
    assert.ok(fs.statSync(path.join(out, file)).size > 0, file);
    assert.ok(page.includes(`src="${file}"`), file);
  }
  for (const variant of variants) assert.ok(written.some(file => file.startsWith(`${variant}/`)), variant);
});

test("a variant a mascot can not wear is reported, not drawn under its name", t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "previews-"));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const needsMascot = Object.entries(loadScenes()).flatMap(([scene, { variants }]) => variants
    .filter(variant => variant.requires.some(anchor => anchor.startsWith("mascot.")))
    .map(({ id }) => `${scene}/${id}`));
  assert.ok(needsMascot.length, "no built-in variant needs a mascot anchor any more: pick another case");
  const written = buildPreviews(out, [{ id: "no-mascot", name: "Sam Rivera", mascot: "none" }]);
  const page = fs.readFileSync(path.join(out, "index.html"), "utf8");
  for (const variant of needsMascot) {
    assert.ok(!written.some(file => file.startsWith(`${variant}/`)), variant);
    assert.ok(!fs.existsSync(path.join(out, variant, "no-mascot-en-dark.svg")), variant);
  }
  assert.match(page, /no-mascot: this mascot or name lacks an anchor the variant requires/);
});
