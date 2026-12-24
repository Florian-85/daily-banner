"use strict";
// Writes a static page showing every scene variant, and the banner of any day of a year
// (docs/design-anchors-variants.md, "Contributions"). It only writes files: publishing them is a separate choice.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { validate } = require("../src/lib/config.cjs");
const { generate, OUTPUT } = require("../src/lib/generate.cjs");
const { SCENES, assertScenes } = require("../src/lib/scenes.cjs");
const { esc } = require("../src/lib/svg.cjs");

const MASCOTS = ["cat", "stars"];
const MASCOTS_FR = { cat: "chat", stars: "étoiles" }; // so that a French search finds them too
const root = path.join(__dirname, "..");
const sample = () => JSON.parse(fs.readFileSync(path.join(root, "examples", "daily-banner.json"), "utf8"));
const draw = (config, options) => {
  const { files, selection } = generate(config, options);
  return { svg: files.get(OUTPUT.main), selection };
};

// The search of the gallery. Both functions are copied into the page as they are: keep them free of outside names.
// Every word of the query must start a word of the text; case and accents do not count.
function wordsOf(text) {
  return String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/œ/g, "oe").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function matches(text, query) {
  const words = wordsOf(text);
  return wordsOf(query).every(part => words.some(word => word.startsWith(part)));
}

const keywordButtons = keywords => [...new Set(keywords)]
  .map(word => `<button type="button" class="keyword">${esc(word)}</button>`).join(" ");

function variantCards(out, year) {
  fs.mkdirSync(path.join(out, "variants"), { recursive: true });
  const cards = [];
  for (const [scene, { variants }] of Object.entries(SCENES)) {
    for (const variant of variants) {
      const { id } = variant;
      const results = MASCOTS.map(mascot => ({
        mascot, ...draw(validate({ ...sample(), mascot, variants: { [scene]: `fixed:${id}` } }), { date: `${year}-02-10`, scene }),
      })).filter(result => result.selection.scene === scene); // a mascot without the anchors drops the variant
      const key = `${scene}.${id}`; // a "." is in no scene or variant name: two pairs never meet
      const file = `variants/${key}.svg`;
      const keywords = [...variant.keywords.en, ...variant.keywords.fr];
      const mascots = results.map(result => result.mascot);
      const searched = [variant.name, scene, id, variant.author, ...variant.tags, ...mascots, ...mascots.map(mascot => MASCOTS_FR[mascot]), ...keywords].join(" · ");
      if (results.length) fs.writeFileSync(path.join(out, file), results[0].svg);
      cards.push(`<section id="${key}" data-search="${esc(searched)}">
<h3>${esc(variant.name)} <small>${esc(`${scene} / ${id}`)}</small></h3>
${results.length ? `<img src="${file}" alt="${esc(variant.name)}" loading="lazy">` : ""}
<p>by ${esc(variant.author)} · Tags: ${esc(variant.tags.join(", ") || "none")} · Works with: ${esc(mascots.join(", ") || "none")}</p>
<p>${keywordButtons(keywords)}</p>
</section>`);
    }
  }
  return cards;
}

const allKeywords = () => Object.values(SCENES)
  .flatMap(scene => scene.variants.flatMap(variant => [...variant.keywords.en, ...variant.keywords.fr]))
  .sort((a, b) => a.localeCompare(b, "fr"));

// Identical banners share one file, named after their content.
function dayBanners(out, year) {
  fs.mkdirSync(path.join(out, "days"), { recursive: true });
  const config = validate(sample());
  const days = {};
  // The year and the next one: a rebuild missed on January 1 still leaves the new year in the date picker.
  for (let time = Date.UTC(year, 0, 1); time < Date.UTC(year + 2, 0, 1); time += 86400000) {
    const date = new Date(time).toISOString().slice(0, 10);
    const { svg } = draw(config, { date });
    const file = `days/${crypto.createHash("sha256").update(svg).digest("hex").slice(0, 16)}.svg`;
    fs.writeFileSync(path.join(out, file), svg);
    days[date] = file;
  }
  return days;
}

function checkYear(year) {
  if (!Number.isInteger(year) || year < 1000 || year > 9998) throw new Error("The year must have four digits.");
  return year;
}

function buildGallery(out, year) {
  checkYear(year);
  assertScenes();
  const cards = variantCards(out, year);
  const days = dayBanners(out, year);
  fs.writeFileSync(path.join(out, "index.html"), `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Daily banner gallery</title>
<style>body{font-family:sans-serif;max-width:880px;margin:24px auto;padding:0 16px}img{width:100%}small{color:#666;font-weight:normal}input[type=search]{width:100%;box-sizing:border-box;font-size:16px;padding:8px}button{font:inherit;font-size:14px;margin:2px 0;padding:5px 10px;border:1px solid #bbb;border-radius:14px;background:#f4f4f4;color:#111;cursor:pointer}button[aria-pressed=true]{background:#111;color:#fff}</style>
<h1>Daily banner gallery</h1>
<h2>Preview a date</h2>
<p><label>Date <input type="date" id="date" min="${year}-01-01" max="${year + 1}-12-31" value="${year}-01-01"></label></p>
<img id="day" src="${days[`${year}-01-01`]}" alt="Banner of the chosen date">
<h2>Scene variants</h2>
<p><label>Search (English or French)<br><input type="search" id="search" placeholder="snow, fête, orange…" autocomplete="off"></label></p>
<details><summary>All keywords</summary><p>${keywordButtons(allKeywords())}</p></details>
<p><span id="count" role="status">${cards.length} of ${cards.length} variants</span> <button type="button" id="clear" hidden>Show all</button></p>
${cards.join("\n")}
<script>
const DAYS = ${JSON.stringify(days)};
const input = document.getElementById("date");
input.addEventListener("input", () => { if (DAYS[input.value]) document.getElementById("day").src = DAYS[input.value]; });
${wordsOf}
${matches}
const search = document.getElementById("search");
const cards = [...document.querySelectorAll("section")];
const keywords = [...document.querySelectorAll(".keyword")];
function filter() {
  let shown = 0;
  for (const card of cards) {
    card.hidden = !matches(card.dataset.search, search.value);
    if (!card.hidden) shown++;
  }
  document.getElementById("count").textContent = shown + " of " + cards.length + " variants";
  document.getElementById("clear").hidden = !search.value;
  for (const button of keywords) button.setAttribute("aria-pressed", button.textContent === search.value);
}
search.addEventListener("input", filter);
document.getElementById("clear").addEventListener("click", () => { search.value = ""; filter(); });
// A second click on the keyword in use takes the filter off.
for (const button of keywords) button.addEventListener("click", () => {
  search.value = search.value === button.textContent ? "" : button.textContent;
  filter();
});
filter(); // a browser may have kept the words typed before a reload
</script>
</html>
`);
}

if (require.main === module) {
  const out = path.join(root, "out", "gallery"); // never a folder given by someone: it is emptied first
  const year = checkYear(Number(process.argv[2] ?? new Date().getUTCFullYear())); // before anything is removed
  assertScenes(); // same for a broken variant
  fs.rmSync(out, { recursive: true, force: true });
  buildGallery(out, year);
  console.log(`Gallery written to ${out}`);
}

module.exports = { buildGallery, matches };
