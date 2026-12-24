"use strict";
// The sanitizer reads SVG written by strangers: everything here that is refused must stay refused.

const test = require("node:test");
const assert = require("node:assert/strict");
const { sanitizeSvg, SvgError, LIMITS, ELEMENTS } = require("./lib/sanitize-svg.cjs");

const clean = markup => sanitizeSvg(markup, { idPrefix: "p" });
const refused = (markup, why) => assert.throws(() => clean(markup), SvgError, `accepted: ${why ?? markup}`);

test("shapes, groups, gradients and slow animations are written again", () => {
  const input = `<defs><linearGradient id="a" x1="0" x2="1"><stop offset="0" stop-color="#fff"/></linearGradient></defs>
    <g transform="translate(1,2) rotate(-3 4 5)">
      <path d="M0,0 C-4,-5 -9,-4 -14,0 Z" fill='url(#a)' stroke="#0B0B10" stroke-width="1.5"/>
      <circle cx="0" cy="0" r="3"><animate attributeName="opacity" values="1;.3;1" dur=".9s" repeatCount="indefinite"/></circle>
    </g>`;
  assert.throws(() => clean(input), SvgError); // ".7s" without a leading digit is not a time
  const output = clean(input.replace('dur=".9s"', 'dur="1s"'));
  assert.match(output, /^<defs><linearGradient id="p-a"/);
  assert.match(output, /fill="url\(#p-a\)"/);
  assert.equal(clean('<rect x="1" y="2" width="3" height="4"  />'), '<rect x="1" y="2" width="3" height="4"/>');
});

test("anything that runs, loads or escapes is refused", () => {
  const attacks = [
    "<script>alert(1)</script>", "<script/>", "<SCRIPT/>", "<foreignObject/>", '<image href="x.png"/>', '<use href="#a"/>',
    '<a href="https://example.com"><rect/></a>', "<style/>", "<svg/>", "<filter/>", "<text/>", "<constructor/>", "<toString/>",
    '<rect onload="alert(1)"/>', '<rect onclick="x"/>', '<rect style="fill:url(https://example.com)"/>', '<rect class="a"/>',
    '<rect href="#a"/>', '<rect xlink:href="#a"/>', '<rect xmlns="http://www.w3.org/1999/xhtml"/>', '<rect constructor="1"/>', '<rect __proto__="1"/>',
    '<rect fill="url(https://example.com/x)"/>', '<rect fill="url(#missing)"/>', '<rect fill="url(data:image/svg+xml,x)"/>',
    '<rect fill="javascript:alert(1)"/>', '<rect fill="#fff&quot;/&gt;&lt;script&gt;"/>', '<rect fill="&#x3c;script>"/>',
    '<rect fill="red" fill="red"/>', '<rect x="1e9"/>', '<rect x="100000"/>', '<rect fill="#fff" x="1"y="2"/>',
    "<!-- c --><rect/>", '<?xml version="1.0"?><rect/>', "<!DOCTYPE svg><rect/>", "<![CDATA[x]]>", "text<rect/>", "<rect/>text",
    "<g><rect/>", "<rect></g>", "</g>", "<g></rect>", "<rect", "", "   ", "<rect><g/></rect>", "<stop/>", '<g id="A"/>', '<g id="a"/><g id="a"/>',
    '<g id="a"/><rect fill="url(#a)"/>',
  ];
  for (const attack of attacks) refused(attack);
});

test("an animation can not be turned into a link, an event or a remote load", () => {
  const animated = inner => `<rect>${inner}</rect>`;
  const attacks = [
    '<set attributeName="href" to="x"/>', '<animate attributeName="href" values="a;b" dur="2s"/>', '<set attributeName="onload" to="x"/>',
    '<set attributeName="id" to="x"/>', '<set attributeName="style" to="x"/>', '<animate attributeName="fill" values="url(#a);#000" dur="2s"/>',
    '<animate attributeName="opacity" values="1;0" dur="2s" begin="click"/>', '<animate attributeName="opacity" values="1;0" dur="2s" begin="x.end"/>',
    '<animate attributeName="opacity" values="1;0" dur="2s" end="3s"/>', '<animate attributeName="opacity" values="1;0" dur="2s" href="#a"/>',
    '<animateMotion dur="2s"><mpath href="#a"/></animateMotion>', '<animate attributeName="opacity" dur="2s"/>',
    '<animate attributeName="opacity" values="1;0"/>', '<animate attributeName="d" values="M0,0;javascript" dur="2s"/>',
  ];
  for (const attack of attacks) refused(animated(attack));
  refused('<animate attributeName="opacity" values="1;0" dur="2s"/>', "no element to animate");
});

test("nothing may flash more than three times per second", () => {
  const rect = attributes => `<rect><animate attributeName="opacity" ${attributes}/></rect>`;
  assert.ok(clean(rect('values="1;0;1" dur="1s"')));
  refused(rect('values="1;0;1" dur="0.3s"'));
  refused(rect('values="1;0;1;0;1" dur="0.5s"'));
  refused(rect('values="1;0" dur="100ms" repeatCount="indefinite"'));
  refused(rect('values="1;0;1;0;1" keyTimes="0;0.01;0.02;0.03;1" dur="10s"'));
  refused(rect('values="1;0;1" keyTimes="0;0.5" dur="10s"'));
  refused('<rect><set attributeName="opacity" to="0" dur="0.01s"/></rect>');
});

test("the way back to the start of a loop counts too", () => {
  const rect = attributes => `<rect><animate attributeName="opacity" ${attributes} repeatCount="indefinite"/></rect>`;
  refused(rect('values="1;0;1;0" dur="0.51s"'));
  refused(rect('values="1;0;1;0" keyTimes="0;0.34;0.67;1" dur="0.52s"'));
  assert.ok(clean(rect('values="1;0;1;0;1" dur="2s"')));
  assert.ok(clean(rect('values="1;0" dur="0.5s"')));
});

test("keyTimes match the values one for one, and <defs> is not animated", () => {
  refused('<rect><animate attributeName="opacity" values="1" keyTimes="0;1" dur="1s"/></rect>');
  refused('<defs><set attributeName="opacity" to="0"/></defs>');
});

// Several animations can add up to a flash whatever each of them does: a fragment gets one.
test("a fragment has one animation at most, so nothing can add up", () => {
  const blink = 'attributeName="opacity" values="1;0" dur="0.5s" repeatCount="indefinite"';
  refused(`<rect><animate ${blink}/><animate attributeName="fill" values="#fff;#000" dur="1s" begin="-0.5s"/></rect>`, "same element");
  refused(`<rect><animate ${blink}/></rect><rect><animate ${blink} begin="0.25s"/></rect>`, "two elements");
  refused(`<g><animate ${blink}/><rect><animate ${blink} begin="0.085s"/></rect></g>`, "nested");
  refused('<rect><set attributeName="opacity" to="0"/><set attributeName="opacity" to="1" begin="0.01s"/></rect>');
  assert.ok(clean(`<g><animate ${blink}/><rect/><circle/></g>`));
});

// A moving or growing striped drawing flickers however slow the animation is: only appearance changes.
test("nothing moves or changes shape", () => {
  refused('<rect><animateTransform attributeName="transform" type="rotate" values="0;360" dur="9s"/></rect>');
  refused('<rect><animateMotion path="M0,0 L9,0" dur="9s"/></rect>');
  for (const [name, value] of [["x", "9"], ["width", "9"], ["stroke-width", "9"], ["stroke-dashoffset", "9"], ["transform", "scale(2)"], ["d", "M0,0"], ["points", "1 1"]]) {
    for (const element of ["rect", "path", "polygon"]) refused(`<${element}><set attributeName="${name}" to="${value}"/></${element}>`);
  }
  refused('<linearGradient><stop><animate attributeName="offset" values="0;1" dur="9s"/></stop></linearGradient>');
  for (const name of ["opacity"]) assert.ok(clean(`<rect><animate attributeName="${name}" values="0;1" dur="9s"/></rect>`), name);
  for (const name of ["fill", "stroke"]) assert.ok(clean(`<rect><animate attributeName="${name}" values="#000;#fff" dur="9s"/></rect>`), name);
  assert.ok(clean('<linearGradient><stop><animate attributeName="stop-color" from="#000" to="#fff" dur="9s"/></stop></linearGradient>'));
});

// Values SMIL would not interpolate evenly, and repeats that stop in the middle of a cycle.
test("an animation changes evenly and stops at the end of a cycle", () => {
  const rect = attributes => `<rect><animate attributeName="opacity" ${attributes}/></rect>`;
  refused('<rect><animate attributeName="fill" values="none;#fff;none;#fff;none" dur="0.68s"/></rect>', "none switches at once");
  refused(rect('values="-9999;1;-9999" dur="1s"'));
  refused(rect('values="0;2" dur="1s"'));
  refused(rect('from="0" to="9" dur="1s"'));
  refused(rect('by="1" dur="1s"'));
  refused(rect('values="0;1" dur="1s" additive="sum"'));
  for (const repeat of ["0.01", "99.01", "0", "-1"]) refused(rect(`values="0;1" dur="1s" repeatCount="${repeat}"`), repeat);
  assert.ok(clean(rect('values="0;0.5;1;0.5;0" dur="2s" repeatCount="3"')));
});

test("a call without options is refused like any other", () => {
  for (const options of [undefined, null, {}]) assert.throws(() => sanitizeSvg("<rect/>", options), SvgError);
});

test("lists are bounded, and so is what is written back", () => {
  const rect = count => `<rect><animate attributeName="opacity" values="${Array(count).fill("1").join(";")}" dur="99s"/></rect>`;
  assert.ok(clean(rect(LIMITS.listItems)));
  refused(rect(LIMITS.listItems + 1));
  const many = Array.from({ length: LIMITS.elements }, (_, i) => `<g id="a${i}"/>`).join("");
  assert.throws(() => sanitizeSvg(many, { idPrefix: "p".repeat(60) }), SvgError);
});

test("a value built to make a pattern backtrack is refused at once", () => {
  const started = Date.now();
  for (const [attribute, value] of [["transform", `${"translate(1)        ".repeat(300)}x`], ["points", `${"1        ,        ".repeat(300)}x`], ["d", `M${" ".repeat(7000)}x`]]) {
    refused(`<polygon ${attribute === "d" ? "points" : attribute}="${value}"/>`, attribute);
    refused(`<path ${attribute === "points" ? "d" : attribute}="${value}"/>`, attribute);
  }
  refused(`<rect${" ".repeat(8000)}`, "spaces without an end");
  assert.ok(Date.now() - started < 1000);
});

// Single quotes let a double quote into a value: no attribute of any element may let it through.
test("no attribute of any element can break out of its quotes", () => {
  const holder = { stop: inner => `<linearGradient>${inner}</linearGradient>`, animation: inner => `<rect>${inner}</rect>` };
  const base = {
    animate: { attributeName: "opacity", values: "1;0", dur: "2s" },
    set: { attributeName: "opacity", to: "0" },
  };
  for (const [name, { kind, attributes }] of Object.entries(ELEMENTS)) {
    const wrap = holder[kind] ?? (inner => inner);
    const write = values => wrap(`<${name} ${Object.entries(values).map(([key, value]) => `${key}='${value}'`).join(" ")}/>`);
    assert.ok(clean(write(base[name] ?? {})), name);
    for (const key of Object.keys(attributes)) {
      for (const value of ['x" onload="alert(1)', `${base[name]?.[key] ?? "1"}"`]) refused(write({ ...base[name], [key]: value }), `${name} ${key}`);
    }
  }
});

test("the depth limit counts self-closing elements", () => {
  const nested = (depth, leaf) => "<g>".repeat(depth) + leaf + "</g>".repeat(depth);
  for (const leaf of ["<rect/>", "<rect></rect>"]) {
    assert.ok(clean(nested(LIMITS.depth - 1, leaf)));
    refused(nested(LIMITS.depth, leaf));
  }
});

test("size, depth and element counts are bounded", () => {
  refused(`<path d="M0,0 ${"L1,1 ".repeat(2000)}"/>`, "too many bytes");
  refused("<rect/>".repeat(LIMITS.elements + 1), "too many elements");
  refused("<g>".repeat(LIMITS.depth + 1) + "</g>".repeat(LIMITS.depth + 1), "too deep");
  refused('<rect><set attributeName="opacity" to="0"/></rect>'.repeat(LIMITS.animations + 1), "too many animations");
  assert.throws(() => sanitizeSvg("<rect/>", { idPrefix: '"><script>' }), SvgError);
});

// Within one step the drawing may get darker and then lighter again (green to magenta, for instance), once at most
// when what is rendered moves in a straight line. With steps of 0.5s no second touches more than three of them.
test("one step can dip once, so a step lasts half a second at least", () => {
  const blink = (name, values, dur) => `<rect><animate attributeName="${name}" values="${values}" dur="${dur}" repeatCount="indefinite"/></rect>`;
  refused(blink("fill", "#00a900;#ff00ff;#00a900", "0.34s"));
  refused(blink("fill", "#00a900;#ff00ff", "0.49s"));
  refused(blink("opacity", "0;1;0", "0.99s"));
  refused('<rect><set attributeName="opacity" to="0" dur="0.49s"/></rect>');
  assert.ok(clean(blink("fill", "#00a900;#ff00ff;#00a900", "1s")));
});

// Stacked shapes make these opacities bend: white, white and black under one "fill-opacity" brighten, then darken.
test("an opacity that applies shape by shape is not animated", () => {
  refused('<g fill="#fff"><animate attributeName="fill-opacity" values="0;1;0" dur="9s"/><rect/><rect/><rect fill="#000"/></g>');
  for (const name of ["fill-opacity", "stroke-opacity"]) refused(`<rect><set attributeName="${name}" to="0"/></rect>`, name);
  refused('<linearGradient><stop><set attributeName="stop-opacity" to="0"/></stop></linearGradient>');
});
