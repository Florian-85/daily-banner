"use strict";
// The gallery page: every variant with its facts, and the banner of each day of a year.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { buildGallery, matches } = require("../scripts/build-gallery.cjs");
const { SCENES } = require("./lib/scenes.cjs");

const build = t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "gallery-"));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  buildGallery(out, 2028);
  return { out, page: fs.readFileSync(path.join(out, "index.html"), "utf8") };
};

test("every variant is shown with its preview, author, tags and mascots", t => {
  const { out, page } = build(t);
  for (const [scene, { variants }] of Object.entries(SCENES)) {
    for (const { id } of variants) {
      const card = page.split("<section ").find(part => part.startsWith(`id="${scene}.${id}"`));
      assert.ok(card, `${scene}/${id}`);
      // A variant only a custom mascot can wear is listed without a picture.
      const drawn = !card.includes("Works with: none");
      assert.equal(fs.existsSync(path.join(out, "variants", `${scene}.${id}.svg`)), drawn, `${scene}/${id}`);
    }
  }
  assert.match(page, /Works with: cat, stars/);
  assert.match(page, /by [^<]+/);
});

test("a search ignores case and accents, needs every word and matches word starts", () => {
  const text = "Santa hat · noël, chauves-souris, scared, bonnet de père Noël";
  for (const query of ["", "  ", "NOEL", "Noël", "pere noe", "chauve souris", "hat noel"]) assert.ok(matches(text, query), query);
  for (const query of ["red", "noel pi", "ouris"]) assert.ok(!matches(text, query), query);
  assert.ok(matches("poisson d'avril", "d’avril"));
  assert.ok(matches("Cœur", "coeur"));
});

test("every variant can be searched by its keywords in both languages, and the page embeds the same search", t => {
  const { page } = build(t);
  for (const [scene, { variants }] of Object.entries(SCENES)) {
    for (const { id, keywords } of variants) {
      const card = page.split("<section ").find(part => part.startsWith(`id="${scene}.${id}"`));
      const searched = /data-search="([^"]*)"/.exec(card)[1].replaceAll("&#39;", "'").replaceAll("&apos;", "'");
      // Mascot words only for the built-in mascots the card says it works with: a custom one may be needed.
      const mascots = card.includes("Works with: cat, stars") ? ["cat", "chat", "étoiles"] : [];
      for (const word of [scene, id, ...mascots, ...keywords.en, ...keywords.fr]) assert.ok(matches(searched, word), `${id}: ${word}`);
      assert.equal(card.match(/class="keyword"/g).length, new Set([...keywords.en, ...keywords.fr]).size, id);
    }
  }
  assert.ok(page.includes(matches.toString()));
  assert.match(page, /<input type="search" id="search"/);
});

test("each day of the year and of the next one has a banner the date picker can show", t => {
  const { out, page } = build(t);
  const days = JSON.parse(/const DAYS = (\{.*?\});/.exec(page)[1]);
  assert.equal(Object.keys(days).length, 366 + 365); // 2028 is a leap year
  assert.ok(days["2029-01-01"] && days["2029-12-31"]);
  assert.match(page, /min="2028-01-01" max="2029-12-31"/);
  assert.ok(days["2028-02-29"]);
  for (const file of new Set(Object.values(days))) assert.ok(fs.existsSync(path.join(out, file)), file);
  assert.notEqual(days["2028-12-25"], days["2028-02-10"]);
  assert.ok(new Set(Object.values(days)).size < 120, "identical banners share one file");
});

test("the same year gives the same page", t => {
  assert.equal(build(t).page, build(t).page);
});

// Scenes are added to the engine's registry for one test: no built-in variant covers these cases.
const withScenes = (t, scenes) => {
  Object.assign(SCENES, scenes);
  t.after(() => Object.keys(scenes).forEach(name => delete SCENES[name]));
};
const anyVariant = () => Object.values(SCENES)[0].variants[0];

test("two variants never share a file or an anchor", t => {
  withScenes(t, {
    foo: { variants: [{ ...anyVariant(), id: "bar--baz", name: "First" }] },
    "foo--bar": { variants: [{ ...anyVariant(), id: "baz", name: "Second" }] },
  });
  const { out, page } = build(t);
  const ids = [...page.matchAll(/<section id="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(fs.existsSync(path.join(out, "variants", "foo.bar--baz.svg")));
  assert.ok(fs.existsSync(path.join(out, "variants", "foo--bar.baz.svg")));
});

test("a variant no built-in mascot can wear is listed without a picture", t => {
  withScenes(t, { fins: { variants: [{ ...anyVariant(), id: "fin", requires: ["mascot.fin"] }] } });
  const { out, page } = build(t);
  const card = page.split("<section ").find(part => part.startsWith('id="fins.fin"'));
  assert.match(card, /Works with: none/);
  const searched = /data-search="([^"]*)"/.exec(card)[1];
  assert.ok(matches(searched, anyVariant().keywords.en[0]) && !matches(searched, "chat"));
  assert.ok(!card.includes("<img"));
  assert.ok(!fs.existsSync(path.join(out, "variants", "fins.fin.svg")));
});

test("a wrong year is refused before the former gallery is removed", t => {
  const script = path.join(__dirname, "..", "scripts", "build-gallery.cjs");
  const marker = path.join(__dirname, "..", "out", "gallery", "marker.txt");
  const created = fs.mkdirSync(path.dirname(marker), { recursive: true });
  fs.writeFileSync(marker, "kept");
  t.after(() => fs.rmSync(created ?? marker, { recursive: true, force: true }));
  const run = spawnSync(process.execPath, [script, "20x7"], { encoding: "utf8" });
  assert.notEqual(run.status, 0);
  assert.ok(fs.existsSync(marker));
});
