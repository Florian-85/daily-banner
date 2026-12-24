"use strict";
// Several variants of one scene: which one is drawn is deterministic, and tags let an owner say no.

const test = require("node:test");
const assert = require("node:assert/strict");
const { pickVariant } = require("./lib/variants.cjs");
const { validate } = require("./lib/config.cjs");
const { generate, OUTPUT } = require("./lib/generate.cjs");

const variants = [{ id: "a", tags: ["calm"] }, { id: "b", tags: ["scary"] }, { id: "c", tags: ["calm"] }];
const pick = options => pickVariant(variants, { year: 2026, dayNumber: 1, excludeTags: [], ...options })?.id ?? null;

test("rotate changes every year and is the default", () => {
  const ids = [2025, 2026, 2027, 2028].map(year => pick({ year }));
  assert.equal(new Set(ids.slice(0, 3)).size, 3);
  assert.equal(ids[3], ids[0]);
  assert.equal(pick({ policy: "rotate", year: 2027 }), pick({ year: 2027 }));
});

test("by-day also works before 1970", () => {
  for (const dayNumber of [-1, -2, -3]) assert.ok(pick({ policy: "by-day", dayNumber }));
});

test("by-day changes from one day to the next", () => {
  assert.notEqual(pick({ policy: "by-day", dayNumber: 358 }), pick({ policy: "by-day", dayNumber: 359 }));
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

test("by-day does not repeat a variant from one year to the next", () => {
  for (let year = 2025; year < 2030; year += 1) {
    const eve = Math.floor(Date.UTC(year, 11, 31) / 86400000);
    assert.notEqual(pick({ policy: "by-day", year, dayNumber: eve }), pick({ policy: "by-day", year: year + 1, dayNumber: eve + 1 }));
  }
});

// The origin of the day decides, never the name of its event: a pack may call an event "day-0".
test("only the days of the configuration and --scene count as a request", () => {
  const { isRequested } = require("./lib/generate.cjs");
  const config = validate({ name: "Ada", days: [{ date: "10-31", scene: "halloween" }] });
  assert.equal(isRequested(config, HALLOWEEN, {}), true);
  assert.equal(isRequested(config, "2026-12-25", {}), false);
  assert.equal(isRequested(validate({ name: "Ada" }), HALLOWEEN, {}), false);
  assert.equal(isRequested(validate({ name: "Ada" }), HALLOWEEN, { scene: "noel" }), true);
});
