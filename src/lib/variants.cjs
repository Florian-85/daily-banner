"use strict";
// Loads the scene variants of the packs. A variant is data: a list of layers of known types, never code and
// never coordinates (see docs/design-anchors-variants.md). Anything unknown is refused, with the file name.

const fs = require("node:fs");
const path = require("node:path");
const { LANGUAGES } = require("./config.cjs");
const { ASSETS, PARTICLES, OVERLAYS, NAME_EFFECTS } = require("./layers.cjs");

const PACKS_DIR = path.join(__dirname, "..", "..", "packs");
const SLUG = /^[a-z][a-z0-9-]{0,40}$/;
const TAG = /^[a-z][a-z0-9-]{0,39}$/; // as long as an entry of "excludeTags" may be
const ANCHOR = /^(name\.(initial|end)|mascot\.[a-z][a-z0-9-]{0,30})$/; // name anchors are those layout.cjs publishes
// One line of text that is not blank: names, authors and phrases.
const LINE = /^(?=.*\S)[^\p{Cc}\p{Zl}\p{Zp}]{1,48}$/u;
// A search word of the gallery: free text, unlike the closed list of tags.
const KEYWORD = /^(?=.*[\p{L}\p{N}])[^\p{Cc}\p{Zl}\p{Zp}]{1,30}$/u;
const COLOR = /^#[0-9A-Fa-f]{6}$/;
const KEYS = ["$schema", "id", "scene", "name", "author", "tags", "keywords", "requires", "seed", "text", "layers"];

const has = (table, key) => typeof key === "string" && Object.hasOwn(table, key);
const isObject = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const strings = (value, pattern) => Array.isArray(value) && value.every(item => typeof item === "string" && pattern.test(item));

function only(object, keys, fail, what) {
  for (const key of Object.keys(object)) if (!keys.includes(key)) fail(`unknown option "${key}" in ${what}.`);
}

// Adds one layer to the groups that banner.cjs draws: behind, name effect, onName, onMascot, overlay.
function addLayer(out, layer, fail) {
  if (!isObject(layer)) fail("a layer must be an object.");
  if (layer.type === "particles") {
    only(layer, ["type", "kind"], fail, "a particles layer");
    if (!has(PARTICLES, layer.kind)) fail(`unknown particles ${JSON.stringify(layer.kind)}.`);
    const { draw, group } = PARTICLES[layer.kind];
    out[group].push(draw);
  } else if (layer.type === "overlay") {
    only(layer, ["type", "kind"], fail, "an overlay layer");
    if (!has(OVERLAYS, layer.kind)) fail(`unknown overlay ${JSON.stringify(layer.kind)}.`);
    out.overlay.push(OVERLAYS[layer.kind]);
  } else if (layer.type === "attach") {
    only(layer, ["type", "asset", "target"], fail, "an attach layer");
    if (!has(ASSETS, layer.asset)) fail(`unknown asset ${JSON.stringify(layer.asset)}.`);
    const { draw, target } = ASSETS[layer.asset];
    if (layer.target !== target) fail(`asset "${layer.asset}" attaches to "${target}" only.`);
    out[target.startsWith("name.") ? "onName" : "onMascot"].push(draw);
  } else if (has(NAME_EFFECTS, layer.type)) {
    const effect = NAME_EFFECTS[layer.type];
    only(layer, ["type", "target", ...effect.keys], fail, `a ${layer.type} layer`);
    if (layer.target !== "name.initial") fail(`a ${layer.type} layer targets "name.initial" only.`);
    if (out.nameEffect) fail("only one effect on the letter.");
    if (layer.type === "motion" && layer.kind !== "fall") fail(`unknown motion ${JSON.stringify(layer.kind)}.`);
    if (layer.type === "glow") {
      if (!(isObject(layer.color) && [layer.color.dark, layer.color.light].every(color => typeof color === "string" && COLOR.test(color)))) fail('"color" needs a "dark" and a "light" colour written #RRGGBB.');
      only(layer.color, ["dark", "light"], fail, '"color"');
    }
    out.nameEffect = layer.type === "motion" ? { type: "fall" } : { type: "glow", color: { ...layer.color } };
  } else fail(`unknown layer type ${JSON.stringify(layer.type)}.`);
}

function readVariant(file, scene) {
  const fail = message => { throw new Error(`Scene variant ${file}: ${message}`); };
  let variant;
  try {
    variant = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
  } catch (error) {
    fail(error.message);
  }
  if (!isObject(variant)) fail("must be a JSON object.");
  only(variant, KEYS, fail, "the variant");
  if (!SLUG.test(variant.id ?? "") || variant.id !== path.basename(file, ".json")) fail('"id" must be the name of the file.');
  if (variant.scene !== scene) fail('"scene" must be the name of its folder.');
  for (const key of ["name", "author"]) if (typeof variant[key] !== "string" || !LINE.test(variant[key])) fail(`"${key}" must be one line of 1 to 48 characters.`);
  if (variant.$schema !== undefined && typeof variant.$schema !== "string") fail('"$schema" must be a path.');
  if (!strings(variant.tags, TAG)) fail('"tags" must be a list of words.');
  const { keywords } = variant;
  const words = value => strings(value, KEYWORD) && value.length > 0 && value.length <= 20 && new Set(value).size === value.length;
  if (!isObject(keywords) || !LANGUAGES.every(language => words(keywords[language]))) {
    fail(`"keywords" needs 1 to 20 different words or short phrases for each of: ${LANGUAGES.join(", ")}.`);
  }
  only(keywords, LANGUAGES, fail, '"keywords"');
  if (!strings(variant.requires, ANCHOR)) fail('"requires" must be a list of anchors: "name.initial", "name.end" or "mascot.<anchor>".');
  if (!Number.isInteger(variant.seed)) fail('"seed" must be a whole number.');
  if (!isObject(variant.text)) fail('"text" must be an object.');
  only(variant.text, ["mode", "phrases"], fail, '"text"');
  const { mode, phrases } = variant.text;
  const list = value => strings(value, LINE) && value.length > 0;
  if (!["prefix", "replace"].includes(mode) || !isObject(phrases) || !Object.keys(phrases).length || !Object.values(phrases).every(list)) {
    fail('"text" needs a "mode" ("prefix" or "replace") and at least one phrase per language.');
  }
  only(phrases, LANGUAGES, fail, '"phrases"');
  if (!Array.isArray(variant.layers) || !variant.layers.length) fail('"layers" must be a non-empty list.');
  const out = { id: variant.id, name: variant.name, author: variant.author, tags: variant.tags, keywords: variant.keywords, requires: variant.requires, mode, seed: variant.seed, phrases, behind: [], onName: [], onMascot: [], overlay: [] };
  for (const layer of variant.layers) addLayer(out, layer, fail);
  return out;
}

const isDirectory = directory => Boolean(fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory());
const folders = directory => (isDirectory(directory) ? fs.readdirSync(directory, { withFileTypes: true }) : [])
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();

// { sceneId: { variants: [definition] } }, in a stable order (pack, then scene, then variant id).
function loadScenes(packsDir = PACKS_DIR) {
  const scenes = Object.create(null); // a scene may be called "constructor" without surprises
  const sources = new Map();
  const checkName = (name, directory) => {
    if (!SLUG.test(name)) throw new Error(`Scene folder ${directory}: "${name}" must be lowercase letters, digits and dashes.`);
  };
  // Like packs.cjs, a folder is a pack when it has a pack.json.
  for (const pack of folders(packsDir).filter(name => fs.existsSync(path.join(packsDir, name, "pack.json")))) {
    checkName(pack, path.join(packsDir, pack));
    const root = path.join(packsDir, pack, "scenes");
    for (const scene of folders(root)) {
      checkName(scene, path.join(root, scene));
      const directory = path.join(root, scene, "variants");
      const files = isDirectory(directory) ? fs.readdirSync(directory).filter(name => name.endsWith(".json")).sort() : [];
      if (!files.length) throw new Error(`Scene "${scene}" has no variant (${directory}).`);
      scenes[scene] ??= { variants: [] };
      for (const file of files) {
        const source = path.join(directory, file);
        const variant = readVariant(source, scene);
        const key = `${scene}/${variant.id}`;
        if (sources.has(key)) throw new Error(`Scene variant ${source}: scene "${scene}" already has a variant "${variant.id}", in ${sources.get(key)}.`);
        sources.set(key, source);
        scenes[scene].variants.push(variant);
      }
    }
  }
  for (const { variants } of Object.values(scenes)) variants.sort((a, b) => (a.id < b.id ? -1 : 1));
  return scenes;
}

// Chooses one variant, without stored state. dayNumber counts days without restarting on January 1.
// policy: "rotate" (by year, default), "by-day" or "fixed:<id>".
// Excluded tags remove variants, except the one the owner fixed; when nothing is left there is no scene,
// unless the owner asked for this scene (explicit): their request wins.
function pickVariant(variants, { policy = "rotate", year, dayNumber, excludeTags = [], explicit = false }) {
  if (policy.startsWith("fixed:")) return variants.find(variant => variant.id === policy.slice(6)) ?? null;
  let allowed = variants.filter(variant => !variant.tags.some(tag => excludeTags.includes(tag)));
  if (!allowed.length && explicit) allowed = variants;
  if (!allowed.length) return null;
  const step = policy === "by-day" ? dayNumber : year; // negative before 1970
  return allowed[((step % allowed.length) + allowed.length) % allowed.length];
}

module.exports = { loadScenes, pickVariant };
