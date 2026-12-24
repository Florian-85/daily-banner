"use strict";
// Checks an SVG fragment written by someone else (docs/design-anchors-variants.md, "Safety").
// It does not clean: whatever is not on the allow lists is refused. The result is written again from the
// checked tree, so no input text reaches the banner unchecked. Values are matched against strict patterns
// that contain no quote, "<", "&", ":", "/" or backslash (the one exception is an exact url(#id)).

const LIMITS = { bytes: 8192, elements: 200, animations: 40, depth: 12, listItems: 64 };
const MIN_STEP_SECONDS = 0.17; // two steps make one flash: at most 3 flashes per second (WCAG 2.3.1)
const MIN_CYCLE_SECONDS = 0.34;

class SvgError extends Error {}
const fail = message => { throw new SvgError(`SVG refused: ${message}`); };

// ---------- value types ----------
const NUMBER = "[+-]?(?:\\d{1,4}(?:\\.\\d{0,6})?|\\.\\d{1,6})";
const whole = pattern => value => new RegExp(`^(?:${pattern})$`).test(value);
const oneOf = (...words) => value => words.includes(value);
const number = whole(NUMBER);
const length = whole(`${NUMBER}%?`);
const numbers = whole(`\\s*${NUMBER}(?:(?:\\s*,\\s*|\\s+)${NUMBER})*\\s*`);
const color = whole("none|#[0-9A-Fa-f]{3}|#[0-9A-Fa-f]{6}");
// Every pattern is written so that a refused value fails at once: no two neighbouring "\s*" (catastrophic backtracking).
const paint = value => color(value) || /^url\(#[a-z][a-z0-9-]{0,30}\)$/.test(value);
const pathData = whole("\\s*[Mm][MmLlHhVvCcSsQqTtAaZz0-9.,+\\-\\s]*");
const seconds = value => {
  const found = /^([+-]?\d{1,4}(?:\.\d{1,3})?)(ms|s)$/.exec(value);
  return found ? Number(found[1]) / (found[2] === "ms" ? 1000 : 1) : null;
};
const time = value => seconds(value) !== null;
// A motion path: straight segments only, so that the time each one takes can be computed.
const POINT = `\\s*${NUMBER}(?:\\s*,\\s*|\\s+)${NUMBER}`;
const motionPath = whole(`\\s*M${POINT}(?:\\s*L${POINT})+(?:\\s*Z)?\\s*`);
// What an animated value may be made of; checkAnimation then checks it against the type of its target.
const animatedValue = whole("[0-9A-Za-z#.,;+\\-%\\s]*");
const transform = whole(`\\s*(?:(?:translate|scale|rotate|skewX|skewY|matrix)\\(\\s*${NUMBER}(?:(?:\\s*,\\s*|\\s+)${NUMBER}){0,5}\\s*\\)\\s*(?:,\\s*)?)+`);

// ---------- elements and their attributes ----------
const PAINTING = {
  fill: paint, stroke: paint, "stroke-width": length, opacity: number, "fill-opacity": number, "stroke-opacity": number,
  "stroke-linecap": oneOf("butt", "round", "square"), "stroke-linejoin": oneOf("miter", "round", "bevel"),
  "stroke-dasharray": value => value === "none" || numbers(value), "stroke-dashoffset": length,
  "fill-rule": oneOf("nonzero", "evenodd"), transform,
};
// Every attribute has a check: all of them are applied to every element, animations included.
const id = whole("[a-z][a-z0-9-]{0,30}");
const GRADIENT = { id, gradientUnits: oneOf("userSpaceOnUse", "objectBoundingBox"), spreadMethod: oneOf("pad", "reflect", "repeat") };
const TIMING = { dur: time, begin: time, repeatCount: value => value === "indefinite" || number(value) };
const attributeName = whole("[a-z][A-Za-z0-9-]{0,30}");
const keyTimes = whole("[0-9.;\\s]+");
const ANIMATION = { ...TIMING, attributeName, values: animatedValue, from: animatedValue, to: animatedValue, by: animatedValue, keyTimes, additive: oneOf("sum", "replace") };

const shape = attributes => ({ kind: "shape", attributes: { id, ...attributes, ...PAINTING } });
const ELEMENTS = {
  g: { kind: "group", attributes: { id, ...PAINTING } },
  defs: { kind: "group", attributes: {} },
  path: shape({ d: pathData }),
  rect: shape({ x: length, y: length, width: length, height: length, rx: length, ry: length }),
  circle: shape({ cx: length, cy: length, r: length }),
  ellipse: shape({ cx: length, cy: length, rx: length, ry: length }),
  line: shape({ x1: length, y1: length, x2: length, y2: length }),
  polyline: shape({ points: numbers }),
  polygon: shape({ points: numbers }),
  linearGradient: { kind: "gradient", attributes: { ...GRADIENT, x1: length, y1: length, x2: length, y2: length } },
  radialGradient: { kind: "gradient", attributes: { ...GRADIENT, cx: length, cy: length, r: length, fx: length, fy: length } },
  stop: { kind: "stop", attributes: { offset: length, "stop-color": color, "stop-opacity": number } },
  animate: { kind: "animation", attributes: ANIMATION },
  set: { kind: "animation", attributes: { ...TIMING, attributeName, to: animatedValue } },
  animateTransform: { kind: "animation", attributes: { ...ANIMATION, type: oneOf("translate", "scale", "rotate", "skewX", "skewY") } },
  animateMotion: { kind: "animation", attributes: { ...TIMING, path: pathData, rotate: value => value === "auto" || value === "auto-reverse" || number(value) } },
};

// Which kinds of element each kind may hold.
const CHILDREN = {
  root: ["group", "shape", "gradient"],
  group: ["group", "shape", "gradient", "animation"],
  shape: ["animation"],
  gradient: ["stop", "animation"],
  stop: ["animation"],
  animation: [],
};

// ---------- parsing: a strict subset of XML, without text, comments, entities or namespaces ----------
const OPEN = /<([A-Za-z][A-Za-z0-9]*)/y;
const ATTRIBUTE = /\s+([A-Za-z][A-Za-z0-9-]*)\s*=\s*(?:"([^"<>&]*)"|'([^'<>&]*)')/y;
const END = /\s*(\/?)>/y;
const CLOSE = /<\/([A-Za-z][A-Za-z0-9]*)\s*>/y;
const SPACE = /\s*/y;

function parse(markup) {
  let position = 0;
  const match = pattern => {
    pattern.lastIndex = position;
    const found = pattern.exec(markup);
    if (found) position = pattern.lastIndex;
    return found;
  };
  const root = { name: null, kind: "root", children: [] };
  const stack = [root];
  let elements = 0;
  for (;;) {
    match(SPACE);
    if (position >= markup.length) break;
    const closing = match(CLOSE);
    if (closing) {
      if (stack.length === 1 || stack.at(-1).name !== closing[1]) fail(`unexpected </${closing[1]}>.`);
      stack.pop();
      continue;
    }
    const opening = match(OPEN);
    if (!opening) fail(`only elements are allowed (no text, comment, CDATA or declaration), at character ${position}.`);
    const name = opening[1];
    if (!Object.hasOwn(ELEMENTS, name)) fail(`element <${name}> is not allowed.`);
    const { kind, attributes: allowed } = ELEMENTS[name];
    const parent = stack.at(-1);
    if (!CHILDREN[parent.kind].includes(kind)) fail(`<${name}> is not allowed inside ${parent.name ? `<${parent.name}>` : "the fragment itself"}.`);
    const attributes = new Map();
    let found;
    while ((found = match(ATTRIBUTE))) {
      const key = found[1];
      if (!Object.hasOwn(allowed, key)) fail(`attribute "${key}" is not allowed on <${name}>.`);
      if (attributes.has(key)) fail(`attribute "${key}" is written twice on <${name}>.`);
      attributes.set(key, found[2] ?? found[3]);
    }
    const end = match(END);
    if (!end) fail(`<${name}> is not written correctly, at character ${position}.`);
    elements += 1;
    if (stack.length > LIMITS.depth) fail(`elements nested more than ${LIMITS.depth} deep.`); // "<g/>" counts too
    if (elements > LIMITS.elements) fail(`more than ${LIMITS.elements} elements.`);
    const node = { name, kind, attributes, children: [] };
    parent.children.push(node);
    if (!end[1]) {
      stack.push(node);
    }
  }
  if (stack.length > 1) fail(`<${stack.at(-1).name}> is never closed.`);
  if (!root.children.length) fail("it is empty.");
  return root;
}

// ---------- checks ----------
function list(value, key, check) {
  const items = value.split(";").map(item => item.trim());
  if (items.at(-1) === "") items.pop();
  if (!items.length || items.length > LIMITS.listItems || !items.every(check)) fail(`"${key}" has a value that is not allowed (${JSON.stringify(value.slice(0, 60))}).`);
  return items;
}

// Motion is paced: each segment takes its share of "dur" by its length, so each share is checked, not their average.
function checkMotion(path, dur) {
  if (!motionPath(path)) fail('"path" must be "M x,y" followed by "L x,y" points and an optional "Z".');
  const coordinates = path.match(new RegExp(NUMBER, "g")).map(Number);
  const points = [];
  for (let i = 0; i < coordinates.length; i += 2) points.push(coordinates.slice(i, i + 2));
  if (path.includes("Z")) points.push(points[0]);
  const lengths = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1])).filter(Boolean);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  if (lengths.some(length => (dur * length) / total < MIN_STEP_SECONDS)) fail(`a segment of "path" takes less than ${MIN_STEP_SECONDS}s.`);
  // As for "values": the jump back to the start must not come on top of a turn.
  if (lengths.length > 1 && points[0].join() !== points.at(-1).join()) fail('a "path" of several segments must end where it starts.');
}

// An animation changes one attribute of its parent, with values of that attribute's type, and not too fast.
function checkAnimation(node, parent) {
  const { name, attributes } = node;
  if (!parent.name || parent.name === "defs") fail(`<${name}> needs an element to animate.`);
  let check = null;
  if (name === "animate" || name === "set") {
    const target = attributes.get("attributeName");
    const allowed = ELEMENTS[parent.name].attributes;
    if (!target || target === "id" || target === "transform" || !Object.hasOwn(allowed, target)) fail(`<${name}> can not animate "${target}" on <${parent.name}>.`);
    check = target === "fill" || target === "stroke" ? color : allowed[target]; // no url() in an animation
  } else if (name === "animateTransform") {
    if (!["group", "shape"].includes(parent.kind) || attributes.get("attributeName") !== "transform" || !attributes.has("type")) {
      fail('<animateTransform> needs attributeName="transform", a "type", and a shape or group to move.');
    }
    check = numbers;
  } else if (!["group", "shape"].includes(parent.kind) || !attributes.has("path")) {
    fail('<animateMotion> needs a "path" and a shape or group to move.');
  }

  const repeat = attributes.get("repeatCount");
  const dur = attributes.has("dur") ? seconds(attributes.get("dur")) : null;
  if (dur !== null && dur < MIN_CYCLE_SECONDS) fail(`"dur" must be a time of at least ${MIN_CYCLE_SECONDS}s.`);
  if (name === "set") {
    if (!attributes.has("to") || !check(attributes.get("to"))) fail('<set> needs a "to" value of the right type.');
    if (repeat !== undefined) fail("<set> can not repeat.");
    return;
  }
  if (dur === null) fail(`<${name}> needs a "dur".`);

  let steps = 1;
  let items = [];
  if (name === "animateMotion") checkMotion(attributes.get("path"), dur);
  else {
    for (const key of ["from", "to", "by"]) if (attributes.has(key) && !check(attributes.get(key))) fail(`"${key}" has a value that is not allowed.`);
    if (attributes.has("values")) {
      items = list(attributes.get("values"), "values", check);
      steps = Math.max(1, items.length - 1);
      // A loop jumps from the last value back to the first at once: that change would escape the speed limit.
      if (items.length > 2 && items[0] !== items.at(-1)) fail('more than two "values" must end where they start.');
    } else if (!attributes.has("to") && !attributes.has("by")) fail(`<${name}> needs "values", "to" or "by".`);
  }
  if (attributes.has("keyTimes")) {
    const times = list(attributes.get("keyTimes"), "keyTimes", number).map(Number);
    if (times.length !== items.length || times[0] !== 0 || times.at(-1) !== 1) {
      fail('"keyTimes" must go from 0 to 1, with one time for each of the "values".');
    }
    if (times.some((time, i) => i > 0 && (time - times[i - 1]) * dur < MIN_STEP_SECONDS)) fail(`"keyTimes" changes faster than ${MIN_STEP_SECONDS}s.`);
  } else if (dur / steps < MIN_STEP_SECONDS) fail(`"values" change faster than ${MIN_STEP_SECONDS}s.`);
}

// Returns the fragment written again, with every id starting with "<idPrefix>-".
function sanitizeSvg(markup, { idPrefix }) {
  if (!/^[a-z][a-z0-9-]{0,60}$/.test(idPrefix ?? "")) fail("an id prefix is required.");
  if (typeof markup !== "string") fail("it must be a text.");
  if (Buffer.byteLength(markup) > LIMITS.bytes) fail(`more than ${LIMITS.bytes} bytes.`);
  const root = parse(markup);

  const gradients = new Set();
  const ids = new Set();
  const references = [];
  let animations = 0;
  const animated = new Map(); // element -> the attributes already animated: two shifted animations could flash
  const walk = (node, parent) => {
    if (node.kind === "animation") {
      animations += 1;
      if (animations > LIMITS.animations) fail(`more than ${LIMITS.animations} animations.`);
      checkAnimation(node, parent);
      const target = node.name === "animateMotion" ? "motion" : node.attributes.get("attributeName"); // one "transform", whatever its type
      const seen = animated.get(parent) ?? new Set();
      if (seen.has(target)) fail(`two animations of "${target}" on one <${parent.name}>.`);
      animated.set(parent, seen.add(target));
    }
    for (const [key, value] of node.attributes) {
      if (!ELEMENTS[node.name].attributes[key](value)) fail(`attribute "${key}" of <${node.name}> has a value that is not allowed (${JSON.stringify(value.slice(0, 60))}).`);
      if (key === "id") {
        if (ids.has(value)) fail(`id ${JSON.stringify(value)} is used twice.`);
        ids.add(value);
        if (node.kind === "gradient") gradients.add(value);
      } else if (value.startsWith("url(")) references.push(value.slice(5, -1));
    }
    node.children.forEach(child => walk(child, node));
  };
  root.children.forEach(child => walk(child, root));
  for (const id of references) if (!gradients.has(id)) fail(`url(#${id}) points to no gradient of this fragment.`);

  const write = ({ name, attributes, children }) => {
    const written = [...attributes].map(([key, value]) => {
      if (/["<>&]/.test(value)) fail(`"${key}" can not be written.`); // second line of defence behind the checks
      if (key === "id") return ` id="${idPrefix}-${value}"`;
      return ` ${key}="${value.startsWith("url(#") ? `url(#${idPrefix}-${value.slice(5)}` : value.replace(/\s+/g, " ")}"`;
    }).join("");
    return children.length ? `<${name}${written}>${children.map(write).join("")}</${name}>` : `<${name}${written}/>`;
  };
  return root.children.map(write).join("");
}

module.exports = { sanitizeSvg, SvgError, LIMITS, ELEMENTS };
