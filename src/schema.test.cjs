"use strict";
// schema/scene-variant.schema.json is what contributors and their editors read; variants.cjs is what runs.
// Both must accept and refuse the same things.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { loadScenes } = require("./lib/variants.cjs");
const { ASSETS, PARTICLES, OVERLAYS, NAME_EFFECTS } = require("./lib/layers.cjs");
const { LANGUAGES } = require("./lib/config.cjs");

const root = path.join(__dirname, "..");
const schema = JSON.parse(fs.readFileSync(path.join(root, "schema", "scene-variant.schema.json"), "utf8"));

// The subset of JSON Schema that the file uses. An unknown keyword fails, so nothing goes unchecked.
function valid(value, node) {
  if (node.$ref) return valid(value, schema.$defs[node.$ref.split("/").pop()]);
  const isObject = Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const types = { object: isObject, array: Array.isArray(value), string: typeof value === "string", integer: Number.isInteger(value) };
  return Object.entries(node).every(([keyword, rule]) => {
    switch (keyword) {
      case "$schema": case "$defs": case "title": case "description": return true;
      case "type": return types[rule];
      case "enum": return rule.includes(value);
      case "const": return value === rule;
      case "pattern": return typeof value !== "string" || new RegExp(rule, "u").test(value);
      case "required": return !isObject || rule.every(key => Object.hasOwn(value, key));
      case "properties": return !isObject || Object.entries(rule).every(([key, child]) => !Object.hasOwn(value, key) || valid(value[key], child));
      case "additionalProperties": return rule !== false || !isObject || Object.keys(value).every(key => Object.hasOwn(node.properties, key));
      case "minProperties": return !isObject || Object.keys(value).length >= rule;
      case "maxItems": return !Array.isArray(value) || value.length <= rule;
      case "uniqueItems": return !rule || !Array.isArray(value) || new Set(value).size === value.length;
      case "minItems": return !Array.isArray(value) || value.length >= rule;
      case "items": return !Array.isArray(value) || value.every(item => valid(item, rule));
      case "contains": {
        if (!Array.isArray(value)) return true;
        const count = value.filter(item => valid(item, rule)).length;
        return count >= (node.minContains ?? 1) && count <= (node.maxContains ?? Infinity);
      }
      case "minContains": case "maxContains": return true; // read with "contains"
      case "oneOf": return rule.filter(child => valid(value, child)).length === 1;
      default: throw new Error(`keyword not checked by this test: ${keyword}`);
    }
  });
}

const variantFiles = () => fs.readdirSync(path.join(root, "packs"), { recursive: true })
  .map(String).filter(file => /variants[\\/][^\\/]+\.json$/.test(file)).map(file => path.join(root, "packs", file));

test("every built-in variant follows the schema and points to it", () => {
  const files = variantFiles();
  const ids = files.map(file => path.basename(file, ".json"));
  for (const id of ["santa-hat", "bats", "confetti", "falling-letter", "snorkel", "digit-rain"]) assert.ok(ids.includes(id), id);
  for (const file of files) {
    const variant = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.ok(valid(variant, schema), file);
    assert.ok(fs.existsSync(path.resolve(path.dirname(file), variant.$schema)), `${file}: $schema`);
  }
});

test("the schema lists the same particles, overlays, assets, effects and languages as the engine", () => {
  const options = schema.$defs.layer.oneOf.map(option => option.properties);
  assert.deepEqual(options.find(p => p.type.const === "particles").kind.enum, Object.keys(PARTICLES));
  assert.deepEqual(options.find(p => p.type.const === "overlay").kind.enum, Object.keys(OVERLAYS));
  assert.deepEqual(options.filter(p => p.type.const === "attach").map(p => [p.asset.const, p.target.const]), Object.entries(ASSETS).map(([id, asset]) => [id, asset.target]));
  assert.deepEqual(schema.properties.layers.contains.properties.type.enum, Object.keys(NAME_EFFECTS));
  assert.deepEqual(Object.keys(schema.properties.text.properties.phrases.properties), LANGUAGES);
});

const good = () => ({
  id: "plain", scene: "demo", name: "Plain", author: "someone", tags: ["calm"], keywords: { en: ["snow"], fr: ["neige"] }, requires: ["name.end", "mascot.tail"], seed: 1,
  text: { mode: "prefix", phrases: { en: ["Hi!"] } },
  layers: [{ type: "particles", kind: "snow" }],
});

// Writes one variant into a throw-away packs folder.
function packs(variant, { pack = "p", scene = "demo", manifest = true } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "db-schema-"));
  const folder = path.join(directory, pack, "scenes", scene, "variants");
  fs.mkdirSync(folder, { recursive: true });
  if (manifest) fs.writeFileSync(path.join(directory, pack, "pack.json"), "{}");
  fs.writeFileSync(path.join(folder, "plain.json"), JSON.stringify(variant));
  return directory;
}

test("the schema and the loader agree", () => {
  assert.ok(valid(good(), schema));
  assert.ok(loadScenes(packs(good())).demo);
  const layer = value => ({ ...good(), layers: [value] });
  const text = value => ({ ...good(), text: value });
  const broken = {
    "unknown option": { ...good(), theme: "funky" },
    "missing seed": { ...good(), seed: undefined },
    "blank name": { ...good(), name: "  " },
    "name too long": { ...good(), name: "a".repeat(49) },
    "author on two lines": { ...good(), author: "a\nb" },
    "tag too long": { ...good(), tags: ["a".repeat(41)] },
    "no keywords": { ...good(), keywords: undefined },
    "keywords in one language": { ...good(), keywords: { en: ["snow"] } },
    "empty keywords": { ...good(), keywords: { en: [], fr: ["neige"] } },
    "keyword too long": { ...good(), keywords: { en: ["a".repeat(31)], fr: ["neige"] } },
    "too many keywords": { ...good(), keywords: { en: Array.from({ length: 21 }, (_, i) => `w${i}`), fr: ["neige"] } },
    "repeated keyword": { ...good(), keywords: { en: ["snow", "snow"], fr: ["neige"] } },
    "blank keyword": { ...good(), keywords: { en: [" "], fr: ["neige"] } },
    "keyword without a letter or a digit": { ...good(), keywords: { en: ["!"], fr: ["neige"] } },
    "keywords in an unknown language": { ...good(), keywords: { en: ["snow"], fr: ["neige"], de: ["Schnee"] } },
    "misspelt name anchor": { ...good(), requires: ["name.iniital"] },
    "banner anchor not published yet": { ...good(), requires: ["banner.top"] },
    "no language": text({ mode: "prefix", phrases: {} }),
    "empty phrases": text({ mode: "prefix", phrases: { en: [] } }),
    "unknown language": text({ mode: "prefix", phrases: { de: ["Hallo"] } }),
    "unknown mode": text({ mode: "append", phrases: { en: ["Hi"] } }),
    "no layer": { ...good(), layers: [] },
    "unknown layer": layer({ type: "script" }),
    "wrong target": layer({ type: "attach", asset: "snorkel", target: "name.initial" }),
    "extra layer option": layer({ type: "particles", kind: "snow", href: "x" }),
    "bad colour": layer({ type: "glow", target: "name.initial", color: { dark: "red", light: "#000000" } }),
    "two effects on the letter": { ...good(), layers: [{ type: "glow", target: "name.initial", color: { dark: "#000000", light: "#000000" } }, { type: "motion", target: "name.initial", kind: "fall" }] },
    "the same effect twice": { ...good(), layers: [{ type: "motion", target: "name.initial", kind: "fall" }, { type: "motion", target: "name.initial", kind: "fall" }] },
    "unknown motion": layer({ type: "motion", target: "name.initial", kind: "spin" }),
  };
  for (const [why, variant] of Object.entries(broken)) {
    const written = JSON.parse(JSON.stringify(variant));
    assert.equal(valid(written, schema), false, `schema accepts: ${why}`);
    assert.throws(() => loadScenes(packs(written)), /plain\.json/, `loader accepts: ${why}`);
  }
});

test("folders without a pack.json are ignored; pack and scene names are checked", () => {
  assert.deepEqual(Object.keys(loadScenes(packs(good(), { manifest: false }))), []);
  assert.throws(() => loadScenes(packs(good(), { pack: "My_Pack" })), /My_Pack/);
  assert.throws(() => loadScenes(packs({ ...good(), scene: "__proto__" }, { scene: "__proto__" })), /__proto__/);
  assert.equal(loadScenes(packs(good())).toString, undefined);
});

test("a file where the variants folder should be is explained", () => {
  const directory = packs(good());
  const variants = path.join(directory, "p", "scenes", "demo", "variants");
  fs.rmSync(variants, { recursive: true });
  fs.writeFileSync(variants, "");
  assert.throws(() => loadScenes(directory), /^Error: Scene "demo" has no variant/);
  fs.rmSync(path.join(directory, "p", "scenes"), { recursive: true });
  fs.writeFileSync(path.join(directory, "p", "scenes"), "");
  assert.deepEqual(Object.keys(loadScenes(directory)), []);
});

test("the same variant in two packs names both files", () => {
  const directory = packs(good());
  fs.cpSync(path.join(directory, "p"), path.join(directory, "q"), { recursive: true });
  assert.throws(() => loadScenes(directory), error => /[\\/]p[\\/]scenes/.test(error.message) && /[\\/]q[\\/]scenes/.test(error.message));
});

test("a broken built-in variant leaves --help usable and is reported without a stack trace", () => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), "db-broken-"));
  for (const item of ["bin", "src", "packs", "fonts", "examples", "package.json"]) fs.cpSync(path.join(root, item), path.join(copy, item), { recursive: true });
  fs.writeFileSync(path.join(copy, "packs", "core", "scenes", "noel", "variants", "santa-hat.json"), "{");
  const run = (...args) => spawnSync(process.execPath, [path.join(copy, "bin", "daily-banner.cjs"), ...args], { cwd: copy, encoding: "utf8", env: { ...process.env, GITHUB_ACTIONS: "" } });
  assert.equal(run("--help").status, 0);
  for (const args of [["scenes"], ["generate", "--config", path.join("examples", "daily-banner.json"), "--out", "out"]]) {
    const result = run(...args);
    assert.equal(result.status, 1, args[0]);
    assert.match(result.stderr, /^daily-banner: Scene variant .*santa-hat\.json/);
    assert.doesNotMatch(result.stderr, /\n\s+at /);
  }
  fs.rmSync(copy, { recursive: true, force: true });
});
