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
      <circle cx="0" cy="0" r="3"><animate attributeName="opacity" values="1;.3;1" dur="2s" repeatCount="indefinite"/></circle>
      <animateTransform attributeName="transform" type="scale" values="1 1;1 .35;1 1" dur=".7s" repeatCount="indefinite"/>
    </g>`;
  assert.throws(() => clean(input), SvgError); // ".7s" without a leading digit is not a time
  const output = clean(input.replace('dur=".7s"', 'dur="0.7s"'));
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
    '<animateTransform attributeName="opacity" type="scale" values="1;2" dur="2s"/>',
  ];
  for (const attack of attacks) refused(animated(attack));
  refused('<animate attributeName="opacity" values="1;0" dur="2s"/>', "no element to animate");
});

test("nothing may flash more than three times per second", () => {
  const rect = attributes => `<rect><animate attributeName="opacity" ${attributes}/></rect>`;
  assert.ok(clean(rect('values="1;0;1" dur="0.34s"')));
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
  assert.ok(clean(rect('values="1;0;1;0;1" dur="0.68s"')));
  assert.ok(clean(rect('values="1;0" dur="0.34s"')));
});

test("each segment of a motion path takes its share of the time, and that share has a floor", () => {
  const motion = (path, dur) => `<rect><animateMotion path="${path}" dur="${dur}" repeatCount="indefinite"/></rect>`;
  // Motion is paced: a long segment leaves almost no time to the short ones, whatever the average.
  refused(motion(`M0,0 L800,0 ${"L820,0 L800,0 ".repeat(4)}L0,0`, "2s"), "long then short");
  refused(motion("M0,0 L9,0 L0,0 L9,0 L0,0", "0.34s"));
  refused(motion("M0,0 L9,0 L0,0 L9,0", "2s"), "several segments that do not end where they start");
  for (const path of ["M", "M0,0", "M0,0 C1,1 2,2 3,3", "M0,0 H9", "M0,0 l9,0", "M0,0 L9,0 M0,0 L9,0"]) refused(motion(path, "9s"), path);
  assert.ok(clean(motion("M0,0 L9,0", "0.34s")));
  assert.ok(clean(motion("M0,0 L9,0 L9,9 Z", "2s")));
  assert.ok(clean(motion("M0,0 L9,0 L0,0", "0.34s")));
});

test("keyTimes match the values one for one, and <defs> is not animated", () => {
  refused('<rect><animate attributeName="opacity" values="1" keyTimes="0;1" dur="1s"/></rect>');
  refused('<defs><animateTransform attributeName="transform" type="scale" values="1;2" dur="1s"/></defs>');
  refused('<defs><animateMotion path="M0,0 L1,1" dur="1s"/></defs>');
});

test("one element gets one animation per attribute, so shifted copies can not flash", () => {
  refused('<rect><set attributeName="opacity" to="0" begin="0s"/><set attributeName="opacity" to="1" begin="0.01s"/></rect>');
  refused('<rect><animate attributeName="opacity" values="1;0" dur="1s"/><animate attributeName="opacity" values="1;0" dur="1s" begin="0.05s"/></rect>');
  refused('<g><animateTransform attributeName="transform" type="translate" values="0;1" dur="1s"/><animateTransform attributeName="transform" type="scale" values="1;2" dur="1s"/></g>');
  assert.ok(clean('<rect><animate attributeName="opacity" values="1;0" dur="1s"/><animate attributeName="x" values="0;9" dur="1s"/></rect>'));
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
    animateTransform: { attributeName: "transform", type: "scale", values: "1;2", dur: "2s" },
    animateMotion: { path: "M0,0 L1,1", dur: "2s" },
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
