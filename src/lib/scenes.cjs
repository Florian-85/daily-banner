"use strict";
// The scenes of the packs. Their content is data (packs/<pack>/scenes/<scene>/variants/); this module only draws it.

const { createRandom, star } = require("./svg.cjs");
const { loadScenes } = require("./variants.cjs");
const { WATER_LINE, WIDTH, HEIGHT } = require("./layers.cjs");

const SCENES = loadScenes();
const SCENE_IDS = Object.keys(SCENES);

function phrasesFor(scene, lang, base) {
  const extra = SCENES[scene]?.phrases[lang];
  if (!extra) return base;
  return SCENES[scene].mode === "replace" ? extra : [...extra, ...base];
}

// Draws one group of layers; each layer receives the same context.
function drawLayers(scene, group, context) {
  const definition = SCENES[scene];
  if (!definition) return "";
  return definition[group].map(layer => layer({ ...context, random: createRandom(definition.seed) })).join("");
}

module.exports = { SCENES, SCENE_IDS, phrasesFor, drawLayers, WATER_LINE, WIDTH, HEIGHT, star };
