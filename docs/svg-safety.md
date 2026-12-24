# SVG written by others: what is accepted

`src/lib/sanitize-svg.cjs` checks a fragment of drawing before it can ever reach a banner. It is **not used by the
engine yet**: no variant or asset can carry free SVG today.

It does not clean. A fragment is accepted as a whole or refused with the reason, and an accepted one is written again
from the checked tree, ids renamed with a prefix.

- Elements: `g`, `defs`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `linearGradient`,
  `radialGradient`, `stop`, `animate`, `animateTransform`, `animateMotion`, `set`.
- No text, comment, declaration, entity, namespace, `style`, `class`, `href`, event attribute or filter.
- Colours are `#RGB`, `#RRGGBB`, `none` or `url(#id)` of a gradient of the same fragment. Times are like `2s` or `500ms`.
- Limits: 8192 bytes, 200 elements, 40 animations, 12 levels. Numbers are below 10000, except inside path data (`d`, `path`), which is not bounded.
- Animations: no step shorter than 0.17 s, no cycle shorter than 0.34 s, one animation per attribute of an element.
  More than two `values` must end where they start, and a motion `path` is made of
  straight lines only (`M x,y L x,y … Z`): each segment must take at least 0.17 s, and several segments must end where
  they start.

**What it can not see**: several animations with shifted `begin` times can still add up to a flash, on different
elements or on different attributes of one element (`opacity` and `fill`, for instance), and nothing checks that the
drawing stays inside the banner. This has to be settled before the engine accepts such SVG.
