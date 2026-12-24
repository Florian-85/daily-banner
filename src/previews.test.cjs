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
const { SCENES } = require("./lib/scenes.cjs");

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
  // No built-in variant requires a mascot anchor yet: one is made to, for this test only.
  const [scene, { variants }] = Object.entries(SCENES)[0];
  const variant = variants[0];
  const { requires } = variant;
  variant.requires = [...requires, "mascot.ear-left"];
  t.after(() => {
    variant.requires = requires;
    fs.rmSync(out, { recursive: true, force: true });
  });
  const written = buildPreviews(out, [{ id: "stars", name: "Sam Rivera", mascot: "stars" }]); // stars have no ears
  assert.ok(!written.some(file => file.startsWith(`${scene}/${variant.id}/`)));
  assert.deepEqual(fs.readdirSync(path.join(out, scene, variant.id)), []);
  assert.match(fs.readFileSync(path.join(out, "index.html"), "utf8"), /stars: this mascot or name lacks an anchor the variant requires/);
});
