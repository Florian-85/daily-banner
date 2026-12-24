"use strict";
// Scene variants are data (packs/<pack>/scenes/<scene>/variants/<variant>.json): the engine only knows layer types.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadScenes } = require("./lib/variants.cjs");
const { SCENES, SCENE_IDS } = require("./lib/scenes.cjs");

const valid = () => ({
  id: "plain", scene: "demo", name: "Plain", author: "someone", tags: ["calm"], keywords: { en: ["snow"], fr: ["neige"] }, requires: [], seed: 1,
  text: { mode: "prefix", phrases: { en: ["Hi!"], fr: ["Salut !"] } },
  layers: [{ type: "particles", kind: "snow" }],
});

// Writes variants into a throw-away packs folder: { "demo/plain": content }.
function packsWith(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "db-packs-"));
  for (const [key, content] of Object.entries(files)) {
    const [scene, variant] = key.split("/");
    const folder = path.join(root, "p", "scenes", scene, "variants");
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(root, "p", "pack.json"), "{}");
    fs.writeFileSync(path.join(folder, `${variant}.json`), typeof content === "string" ? content : JSON.stringify(content));
  }
  return root;
}

test("the built-in scenes all come from variant files of the packs", () => {
  assert.deepEqual([...SCENE_IDS].sort(), ["april-fools", "birthday", "halloween", "new-year", "noel", "pi"]);
  assert.deepEqual(SCENES.noel.variants[0].requires, ["name.initial"]);
  assert.deepEqual(SCENES.halloween.variants[0].tags, ["scary"]);
});

test("a valid variant loads", () => {
  assert.deepEqual(Object.keys(loadScenes(packsWith({ "demo/plain": valid() }))), ["demo"]);
});

test("a broken variant is refused with a message that names the file", () => {
  const broken = {
    "not JSON": "{",
    "not an object": "null",
    "unknown option": { ...valid(), colour: "red" },
    "id differs from the file name": { ...valid(), id: "other" },
    "scene differs from the folder": { ...valid(), scene: "other" },
    "unknown layer type": { ...valid(), layers: [{ type: "script" }] },
    "unknown particles": { ...valid(), layers: [{ type: "particles", kind: "toString" }] },
    "unknown asset": { ...valid(), layers: [{ type: "attach", asset: "knife", target: "name.initial" }] },
    "wrong target": { ...valid(), layers: [{ type: "attach", asset: "santa-hat", target: "mascot.base" }] },
    "unknown layer option": { ...valid(), layers: [{ type: "particles", kind: "snow", href: "x" }] },
    "colour that is not a colour": { ...valid(), layers: [{ type: "glow", target: "name.initial", color: { dark: "\"/><script>", light: "#000000" } }] },
    "two name effects": { ...valid(), layers: [{ type: "motion", kind: "fall", target: "name.initial" }, { type: "motion", kind: "fall", target: "name.initial" }] },
    "bad phrases": { ...valid(), text: { mode: "prefix", phrases: { en: "Hi" } } },
    "empty phrase list": { ...valid(), text: { mode: "replace", phrases: { en: [] } } },
    "no language at all": { ...valid(), text: { mode: "replace", phrases: {} } },
    "unknown language": { ...valid(), text: { mode: "prefix", phrases: { de: ["Hallo!"] } } },
    "unknown text option": { ...valid(), text: { ...valid().text, speed: 2 } },
    "unknown colour option": { ...valid(), layers: [{ type: "glow", target: "name.initial", color: { dark: "#000000", light: "#000000", neon: "#000000" } }] },
    "colour written as a list": { ...valid(), layers: [{ type: "glow", target: "name.initial", color: { dark: ["#000000"], light: "#000000" } }] },
    "blank phrase": { ...valid(), text: { mode: "prefix", phrases: { en: ["   "] } } },
    "phrase with a line separator": { ...valid(), text: { mode: "prefix", phrases: { en: ["a\u2028b"] } } },
    "tag longer than excludeTags accepts": { ...valid(), tags: ["a".repeat(41)] },
    "bad seed": { ...valid(), seed: 1.5 },
  };
  for (const [why, content] of Object.entries(broken)) {
    assert.throws(() => loadScenes(packsWith({ "demo/plain": content })), /plain\.json/, why);
  }
});

test("a scene folder without variants is refused with a clear message", () => {
  const root = packsWith({});
  fs.mkdirSync(path.join(root, "p", "scenes", "demo"), { recursive: true });
  fs.writeFileSync(path.join(root, "p", "pack.json"), "{}");
  assert.throws(() => loadScenes(root), /no variant/);
});

test("a scene can have several variants, in a stable order", () => {
  const scenes = loadScenes(packsWith({ "demo/second": { ...valid(), id: "second" }, "demo/plain": valid() }));
  assert.deepEqual(scenes.demo.variants.map(variant => variant.id), ["plain", "second"]);
});

test("two packs may not give the same variant of a scene", () => {
  const root = packsWith({ "demo/plain": valid() });
  fs.cpSync(path.join(root, "p"), path.join(root, "q"), { recursive: true });
  assert.throws(() => loadScenes(root), /plain\.json.*already/);
});
