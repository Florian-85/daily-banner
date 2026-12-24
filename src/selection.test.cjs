"use strict";
// Several variants of one scene: which one is drawn is deterministic, and tags let an owner say no.

const test = require("node:test");
const assert = require("node:assert/strict");
const { pickVariant } = require("./lib/variants.cjs");
const { validate } = require("./lib/config.cjs");
const { generate, OUTPUT } = require("./lib/generate.cjs");

const variants = [{ id: "a", tags: ["calm"] }, { id: "b", tags: ["scary"] }, { id: "c", tags: ["calm"] }];
const pick = options => pickVariant(variants, { year: 2026, dayOfYear: 1, excludeTags: [], ...options })?.id ?? null;

test("rotate changes every year and is the default", () => {
  const ids = [2025, 2026, 2027, 2028].map(year => pick({ year }));
  assert.equal(new Set(ids.slice(0, 3)).size, 3);
  assert.equal(ids[3], ids[0]);
  assert.equal(pick({ policy: "rotate", year: 2027 }), pick({ year: 2027 }));
});

test("by-day changes from one day to the next", () => {
  assert.notEqual(pick({ policy: "by-day", dayOfYear: 358 }), pick({ policy: "by-day", dayOfYear: 359 }));
});

test("fixed always gives the same variant, even with an excluded tag", () => {
  assert.equal(pick({ policy: "fixed:b", excludeTags: ["scary"] }), "b");
});

test("excluded tags remove variants; nothing left means no scene, unless the day was asked for", () => {
  for (const year of [2025, 2026, 2027]) assert.notEqual(pick({ year, excludeTags: ["scary"] }), "b");
  assert.equal(pick({ excludeTags: ["scary", "calm"] }), null);
  assert.notEqual(pick({ excludeTags: ["scary", "calm"], explicit: true }), null);
});

const HALLOWEEN = "2026-10-31";
const banner = (config, options) => generate(validate({ name: "Ada Lovelace", ...config }), { date: HALLOWEEN, ...options });

test("excludeTags switches a pack scene off but keeps the colourful theme of the day", () => {
  const { selection } = banner({ excludeTags: ["scary"] });
  assert.equal(selection.scene, null);
  assert.equal(selection.themes.dark, "funky-dark");
});

test("a day written in the configuration and --scene win over excludeTags", () => {
  assert.equal(banner({ excludeTags: ["scary"], days: [{ date: "10-31", scene: "halloween" }] }).selection.scene, "halloween");
  assert.equal(banner({ excludeTags: ["scary"] }, { scene: "halloween" }).selection.scene, "halloween");
});

test("a variant can be fixed in the configuration", () => {
  const fixed = banner({ variants: { halloween: "fixed:bats" } }).files.get(OUTPUT.main);
  assert.equal(fixed, banner({}).files.get(OUTPUT.main));
});

test("mistakes in variants and excludeTags are explained", () => {
  assert.throws(() => banner({ variants: { halloween: "sometimes" } }), /"variants\.halloween"/);
  assert.throws(() => banner({ variants: [] }), /"variants"/);
  assert.throws(() => banner({ variants: { easter: "rotate" } }), /Unknown scene "easter"/);
  assert.throws(() => banner({ variants: { halloween: "fixed:nope" } }), /Unknown variant "nope".*"bats"/);
  assert.throws(() => banner({ variants: { toString: "rotate" } }), /Unknown scene "toString"/);
  assert.throws(() => banner({ excludeTags: ["scarry"] }), /Unknown tag "scarry"/);
  assert.doesNotThrow(() => banner({ excludeTags: ["violence"] }));
});
