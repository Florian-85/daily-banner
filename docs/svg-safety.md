# SVG written by others: what is accepted

`src/lib/sanitize-svg.cjs` checks a fragment of drawing before it can ever reach a banner. It is **not used by the
engine yet**: no variant or asset can carry free SVG today.

It does not clean. A fragment is accepted as a whole or refused with the reason, and an accepted one is written again
from the checked tree, ids renamed with a prefix.

- Elements: `g`, `defs`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `linearGradient`,
  `radialGradient`, `stop`, `animate`, `set`.
- No text, comment, declaration, entity, namespace, `style`, `class`, `href`, event attribute or filter.
- Colours are `#RGB`, `#RRGGBB`, `none` or `url(#id)` of a gradient of the same fragment.
- Ids are `[a-z][a-z0-9-]{0,30}`. The caller gives an `idPrefix` (`[a-z][a-z0-9-]{0,60}`) and must give each fragment
  of a banner its own.
- Times are written like `2s`, `0.5s` or `500ms`: a digit first, at most 4 before the point and 3 after it.
- Limits: 8192 bytes (as received and as written back), 200 elements, 12 levels, 64 items in `values`. Numbers are below
  10000, except inside path data (`d`), which is not bounded.

## Flashing

No accepted fragment can flash more than three times per second. The rules refuse rather than compute:

- **One animation in the whole fragment**, so that shifted animations can not add up.
- It changes `opacity`, `fill`, `stroke` or `stop-color` (opacity from 0 to 1, plain colours, not `none`). Nothing moves
  or changes shape: a striped drawing that moves flickers at any speed, so `animateTransform` and `animateMotion` are
  refused. `fill-opacity`, `stroke-opacity` and `stop-opacity` are refused too: stacked shapes can make them brighten
  and darken within one step.
- No step shorter than 0.5 s. More than two `values` must end where they start, written the same way (`1` and `1.0`
  differ). `repeatCount` is a whole number or `indefinite`.

Why this is enough: during a step the rendered colour moves in a straight line, so its luminance dips once at most, and
any one second touches three steps at most.

**What this does not cover**: the limit holds for one fragment. A banner that holds several fragments, or a fragment next
to the banner's own animations, can still add up: the engine has to settle that before it accepts such SVG. Nothing
checks either that the drawing stays inside the banner.
