"use strict";
// The scenes of the packs. Their content is data (packs/<pack>/scenes/<scene>/variants/); this module only draws it.

const { createRandom, star } = require("./svg.cjs");
const { loadScenes } = require("./variants.cjs");
const { WATER_LINE, WIDTH, HEIGHT } = require("./layers.cjs");

// A broken variant must not break "--help": the error is kept and raised when the scenes are needed.
let SCENES = Object.create(null);
let loadError = null;
try {
  SCENES = loadScenes();
} catch (error) {
  loadError = error;
}
function assertScenes() {
  if (loadError) throw loadError;
}
const SCENE_IDS = Object.keys(SCENES);

// The words used in "excludeTags": the vocabulary of the design document and whatever the variants carry.
const TAGS = [...new Set(["violence", "religious", "humor", "calm", "scary", "brand-reference",
  ...Object.values(SCENES).flatMap(scene => scene.variants.flatMap(variant => variant.tags))])].sort();

// "variant" is one definition of SCENES[id].variants, or null for an ordinary day.
function phrasesFor(variant, lang, base) {
  const extra = variant?.phrases[lang];
  if (!extra) return base;
  return variant.mode === "replace" ? extra : [...extra, ...base];
}

// Draws one group of layers; each layer receives the same context.
function drawLayers(variant, group, context) {
  if (!variant) return "";
  return variant[group].map(layer => layer({ ...context, random: createRandom(variant.seed) })).join("");
}

module.exports = { SCENES, SCENE_IDS, assertScenes, TAGS, phrasesFor, drawLayers, WATER_LINE, WIDTH, HEIGHT, star };
