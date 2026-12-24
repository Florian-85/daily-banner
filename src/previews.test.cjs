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
  const page = fs.readFileSync(path.join(out, "index.html"), "utf8");
  // A pair of a variant and a case is either fully drawn, or reported in the section of that variant.
  for (const variant of variants) {
    const section = page.split("<h2>").find(part => part.startsWith(`${variant.replace("/", " / ")}</h2>`));
    let drawn = 0;
    for (const id of ["short-name", "long-name", "non-latin", "other-mascot"]) {
      const count = written.filter(file => file.startsWith(`${variant}/${id}-`)).length;
      if (count) assert.equal(count, 2 * THEME_NAMES.length, `${variant} ${id}`);
      else assert.ok(section.includes(`${id}: this mascot or name lacks an anchor`), `${variant} ${id}`);
      drawn += count;
    }
    assert.ok(drawn, variant);
  }
  assert.equal(new Set(written).size, written.length);
  for (const file of written) {
    assert.ok(fs.statSync(path.join(out, file)).size > 0, file);
    assert.ok(page.includes(`src="${file}"`), file);
  }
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
