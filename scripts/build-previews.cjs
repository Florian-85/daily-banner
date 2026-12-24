"use strict";
// Draws every scene variant on a fixed set of difficult configurations, with a page that shows them all:
// what a reviewer looks at when a variant or a drawing changes (docs/design-anchors-variants.md, "Contributions").
const fs = require("node:fs");
const path = require("node:path");
const { validate } = require("../src/lib/config.cjs");
const { generate, OUTPUT } = require("../src/lib/generate.cjs");
const { loadScenes } = require("../src/lib/variants.cjs");
const { esc } = require("../src/lib/svg.cjs");

const CASES = [
  { id: "short-name", name: "Al Wu", mascot: "cat" },
  { id: "long-name", name: "Maximiliane Vanderbergh", mascot: "cat" },
  { id: "non-latin", name: "Зоя Ковалёва", mascot: "cat" },
  { id: "other-mascot", name: "Sam Rivera", mascot: "stars" },
];
const DATE = "2026-02-10"; // any day: the scene and its variant are forced

// Writes the files under "out" and returns their paths, relative to it.
function buildPreviews(out, cases = CASES) {
  const written = [];
  const sections = [];
  for (const [scene, { variants }] of Object.entries(loadScenes())) {
    for (const variant of variants) {
      const images = [];
      const missing = new Set();
      fs.mkdirSync(path.join(out, scene, variant.id), { recursive: true });
      for (const { id, ...person } of cases) {
        for (const lang of ["en", "fr"]) {
          const config = validate({ ...person, lang, subtitle: "Preview", variants: { [scene]: `fixed:${variant.id}` } });
          for (const funky of [false, true]) {
            const { files, selection } = generate(config, { date: DATE, scene, funky });
            if (selection.scene !== scene) { // the engine dropped the variant: this banner does not show it
              missing.add(id);
              continue;
            }
            for (const mode of ["dark", "light"]) {
              const file = `${scene}/${variant.id}/${id}-${lang}-${selection.themes[mode]}.svg`;
              fs.writeFileSync(path.join(out, file), files.get(OUTPUT[mode]));
              written.push(file);
              const label = `${id}, ${lang}, ${selection.themes[mode]}`;
              images.push(`<figure><img src="${file}" alt="${esc(`${scene}: ${label}`)}" loading="lazy"><figcaption>${esc(label)}</figcaption></figure>`);
            }
          }
        }
      }
      const notes = [...missing].map(id => `<p>${esc(id)}: this mascot or name lacks an anchor the variant requires.</p>`);
      sections.push([`<h2>${esc(`${scene} / ${variant.id}`)}</h2>`, ...notes, ...images].join("\n"));
    }
  }
  fs.writeFileSync(path.join(out, "index.html"), `<!doctype html>
<meta charset="utf-8">
<title>Scene previews</title>
<style>body{font-family:sans-serif;margin:24px}figure{display:inline-block;width:420px;margin:0 8px 16px 0}img{width:100%}</style>
${sections.join("\n")}
`);
  return written;
}

if (require.main === module) {
  const out = path.join(__dirname, "..", "out", "previews"); // never a folder given by someone: it is emptied first
  fs.rmSync(out, { recursive: true, force: true });
  console.log(`${buildPreviews(out).length} previews written to ${out}`);
}

module.exports = { buildPreviews };
