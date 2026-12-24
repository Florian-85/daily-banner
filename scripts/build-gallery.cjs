"use strict";
// Writes a static page showing every scene variant, and the banner of any day of a year
// (docs/design-anchors-variants.md, "Contributions"). It only writes files: publishing them is a separate choice.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { validate } = require("../src/lib/config.cjs");
const { generate, OUTPUT } = require("../src/lib/generate.cjs");
const { loadScenes } = require("../src/lib/variants.cjs");
const { esc } = require("../src/lib/svg.cjs");

const MASCOTS = ["cat", "stars"];
const root = path.join(__dirname, "..");
const sample = () => JSON.parse(fs.readFileSync(path.join(root, "examples", "daily-banner.json"), "utf8"));
const draw = (config, options) => {
  const { files, selection } = generate(config, options);
  return { svg: files.get(OUTPUT.main), selection };
};

function variantCards(out, year) {
  fs.mkdirSync(path.join(out, "variants"), { recursive: true });
  const cards = [];
  for (const [scene, { variants }] of Object.entries(loadScenes())) {
    for (const variant of variants) {
      const { id } = variant;
      const results = MASCOTS.map(mascot => ({
        mascot, ...draw(validate({ ...sample(), mascot, variants: { [scene]: `fixed:${id}` } }), { date: `${year}-02-10`, scene }),
      })).filter(result => result.selection.scene === scene); // a mascot without the anchors drops the variant
      const file = `variants/${scene}--${id}.svg`;
      if (results.length) fs.writeFileSync(path.join(out, file), results[0].svg);
      cards.push(`<section id="${scene}--${id}">
<h3>${esc(variant.name)} <small>${esc(`${scene} / ${id}`)}</small></h3>
${results.length ? `<img src="${file}" alt="${esc(variant.name)}" loading="lazy">` : ""}
<p>by ${esc(variant.author)} · Tags: ${esc(variant.tags.join(", ") || "none")} · Works with: ${esc(results.map(result => result.mascot).join(", ") || "none")}</p>
</section>`);
    }
  }
  return cards;
}

// Identical banners share one file, named after their content.
function dayBanners(out, year) {
  fs.mkdirSync(path.join(out, "days"), { recursive: true });
  const config = validate(sample());
  const days = {};
  for (let time = Date.UTC(year, 0, 1); new Date(time).getUTCFullYear() === year; time += 86400000) {
    const date = new Date(time).toISOString().slice(0, 10);
    const { svg } = draw(config, { date });
    const file = `days/${crypto.createHash("sha256").update(svg).digest("hex").slice(0, 16)}.svg`;
    fs.writeFileSync(path.join(out, file), svg);
    days[date] = file;
  }
  return days;
}

function buildGallery(out, year) {
  if (!Number.isInteger(year) || year < 1000 || year > 9999) throw new Error("The year must have four digits.");
  const cards = variantCards(out, year);
  const days = dayBanners(out, year);
  fs.writeFileSync(path.join(out, "index.html"), `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Daily banner gallery</title>
<style>body{font-family:sans-serif;max-width:880px;margin:24px auto;padding:0 16px}img{width:100%}small{color:#666;font-weight:normal}</style>
<h1>Daily banner gallery</h1>
<h2>Preview a date</h2>
<p><label>Date <input type="date" id="date" min="${year}-01-01" max="${year}-12-31" value="${year}-01-01"></label></p>
<img id="day" src="${days[`${year}-01-01`]}" alt="Banner of the chosen date">
<h2>Scene variants</h2>
${cards.join("\n")}
<script>
const DAYS = ${JSON.stringify(days)};
const input = document.getElementById("date");
input.addEventListener("input", () => { if (DAYS[input.value]) document.getElementById("day").src = DAYS[input.value]; });
</script>
</html>
`);
}

if (require.main === module) {
  const out = path.join(root, "out", "gallery"); // never a folder given by someone: it is emptied first
  fs.rmSync(out, { recursive: true, force: true });
  buildGallery(out, Number(process.argv[2] ?? new Date().getUTCFullYear()));
  console.log(`Gallery written to ${out}`);
}

module.exports = { buildGallery };
