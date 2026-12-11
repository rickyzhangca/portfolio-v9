import { ZIP_SEGMENTS } from "@/lib/swag-zip";

/**
 * GLSL for the swag bag: the front of an embossed, satin-finish silver pouch
 * puffed with air over its stickers (film height from `swag-bag.ts`), with a
 * printed title and a clear window onto the pile.
 *
 * The laminate carries a fine diamond emboss everywhere but the window and a
 * finer, deeper knurl on its heat seals and zip band, as anti-slip matte
 * pouches do. The emboss is shaded per pixel from its analytic slope at four
 * points per pixel, and fades into extra roughness where the bag is drawn too
 * small to resolve it, so it never shimmers.
 *
 * The film's folds come from a cloth simulation baked in Blender
 * (`tools/blender/swag-bag-wrinkles.py`): sealed film barely stretches, so
 * as the pouch fills, it puckers along the welds and folds off the corners.
 * The live film solver makes the dome; the bake adds its folds.
 *
 * The top: a knurled seal, a strip of loose header film, and the zip band
 * with its two tracks. The zip parts segment by segment (`swag-zip.ts`): the
 * front half of the band, and the film under it, are drawn down and lifted
 * toward the viewer, shaded in the film's own coordinates so the emboss and
 * print travel with it, and the slit shows the bag's metallised inside.
 * `uLayer` 0 draws the whole bag; 1 draws only what lies below the parting
 * zip, so the loose stickers, which lie between the two layers in the DOM,
 * rise out of the slit over the back track and behind the front lip.
 *
 * Lighting is linear: `uKeyColor` is the key light's irradiance and the room
 * is an analytic studio environment (a softbox off toward the key, a dim
 * ceiling, a dark room and a cool strip opposite).
 */

export const SWAG_BAG_VERTEX = /* glsl */ `#version 300 es
in vec2 aCorner;
uniform vec2 uSize;
out vec2 vLocal;
void main() {
  vLocal = aCorner * uSize;
  gl_Position = vec4(aCorner.x * 2.0 - 1.0, 1.0 - aCorner.y * 2.0, 0.0, 1.0);
}
`;

export const SWAG_BAG_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;

#define ZIP_SEGMENTS ${ZIP_SEGMENTS}

in vec2 vLocal;
out vec4 outColor;

uniform vec2 uSize;
/** Device px per local px. */
uniform float uPixel;
/** 0: the whole bag. 1: only what lies below the parting zip. */
uniform float uLayer;

uniform sampler2D uFilm;
uniform vec2 uGrid;
uniform float uCell;
uniform sampler2D uContents;
uniform sampler2D uPrint;
/** Baked folds: mid grey 0, uFoldScale grey levels (of 255) per px. */
uniform sampler2D uFolds;
uniform vec2 uFoldGrid;
uniform float uFoldCell;
uniform float uFoldScale;

uniform vec3 uKeyPos;
uniform vec3 uKeyColor;
uniform vec3 uEnvTint;
uniform vec3 uAmbient;
// The dark studio's horizon tube (studio-rig-wgsl.ts), in local px:
// xyz its two ends, w of A the night mix, w of B the glow.
uniform vec4 uStripA;
uniform vec4 uStripB;
// rgb: the strip's colour-temperature tint, w: render pass (1 = normals).
uniform vec4 uLook;
// Screen px per local px, for the tube's falloff.
uniform float uRigScale;
uniform float uEnv;

uniform float uFill;
/** How far each zip segment has parted, 0..1 of the slit's depth. */
uniform float uZipProfile[ZIP_SEGMENTS];
uniform float uZipOpen;
/** fingertip x, y and how hard it presses (0..1) */
uniform vec3 uFinger;
uniform vec4 uWindow;
uniform float uWindowRadius;
/** side seal, top seal, bottom seal, corner radius */
uniform vec4 uSeals;
/** back track y, gap to the front track, the slit's depth, band half width */
uniform vec4 uZip;

const float PI = 3.14159265;
const vec3 VIEW = vec3(0.0, 0.0, 1.0);
/** Aluminium, a touch cool. */
const vec3 FOIL_F0 = vec3(0.80, 0.815, 0.835);
/** The metallised inside of the back panel, seen through the window. */
const vec3 BACK_ALBEDO = vec3(0.50, 0.51, 0.53);
const float FILM_F0 = 0.04;
/**
 * The key's specular share: a desk lamp's sheen on satin, not a white-out.
 * What is left is compressed (soften) so a lamp right overhead glows
 * rather than glares.
 */
const float KEY_SPECULAR = 0.075;
/** Rotated-grid supersampling offsets, in pixels. */
const vec2 RGSS[4] = vec2[4](
  vec2(0.125, 0.375), vec2(0.375, -0.125),
  vec2(-0.125, -0.375), vec2(-0.375, 0.125));
/**
 * A fine diamond emboss on the face, a finer, deeper knurl on the welds:
 * period in local px and the tilt (slope) of each pyramid's facets.
 */
const float EMBOSS_PITCH = 1.9;
const float EMBOSS_TILT = 0.055;
const float KNURL_PITCH = 0.8;
const float KNURL_TILT = 0.12;
/** How strongly the baked folds show. */
const float FOLD_GAIN = 1.6;
/**
 * The front panel is a stiff laminate: a parting zip tips its whole upper
 * part down and toward the viewer, bending from about this far below the
 * zip (px), and lifts its lip this much per px of drop.
 */
const float LIP_REACH = 55.0;
const float LIP_LIFT = 2.4;
/** A bend spreads sideways as it travels away from the narrow zip. */
const float LIP_SPREAD = 0.55;
/**
 * The room's window: a softbox fixed high to the upper left. It stays put
 * whatever the lamp does; the lamp itself is the key.
 */
const vec3 SOFTBOX = vec3(-0.29, -0.38, 0.878);
/** The horizon tube's ends, cool to warm, and its 3-point quadrature. */
/** Night: the tube's sheen on the dome, the edge hairline and its halo. */
const float NIGHT_SHEEN = 1.4;
const float NIGHT_RIM = 5.0;
const float NIGHT_HALO = 0.6;
const float NIGHT_HALO_WIDTH = 8.0;
const float NIGHT_HALO_REACH = 36.0;
const float NIGHT_WINDOW_RIM = 1.6;
const vec3 STRIP_COOL = vec3(0.88, 0.94, 1.0);
const vec3 STRIP_WARM = vec3(1.0, 0.90, 0.78);
const float STRIP_T[3] = float[3](0.11270167, 0.5, 0.88729833);
const float STRIP_W[3] = float[3](0.27777778, 0.44444444, 0.27777778);

// ---------------------------------------------------------------- shapes

float sq(float x) {
  return x * x;
}

float sdRoundRect(vec2 p, vec2 center, vec2 halfSize, float radius) {
  vec2 q = abs(p - center) - halfSize + radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

/** How full the pillow is, 0..1. */
float puff() {
  return clamp(uFill / 6.0, 0.0, 1.0);
}

float bagSdf(vec2 p) {
  // A puffed pouch draws its sides and bottom in a little at the middle.
  float bow = 1.2 * puff();
  float inX = sin(PI * clamp(p.y / uSize.y, 0.0, 1.0));
  float inY = sin(PI * clamp(p.x / uSize.x, 0.0, 1.0));
  vec2 q = p;
  q.x = uSize.x * 0.5 + (p.x - uSize.x * 0.5) * (uSize.x * 0.5) / (uSize.x * 0.5 - bow * inX);
  q.y = p.y + (p.y / uSize.y) * bow * 0.6 * inY;
  return sdRoundRect(q, uSize * 0.5, uSize * 0.5, uSeals.w);
}

float windowSdf(vec2 p) {
  return sdRoundRect(p, uWindow.xy + uWindow.zw * 0.5, uWindow.zw * 0.5, uWindowRadius);
}

float bandTop() {
  return uZip.x - uZip.w;
}

float bandBottom() {
  return uZip.x + uZip.y + uZip.w;
}

/** Where the zip's two halves meet: the interlock. */
float zipMid() {
  return uZip.x + uZip.y * 0.5;
}

/** Distance into the free film from the nearest weld below the zip. */
float filmDepth(vec2 p) {
  float x = min(p.x - uSeals.x, uSize.x - uSeals.x - p.x);
  float y = min(p.y - bandBottom(), uSize.y - uSeals.z - p.y);
  return min(x, y);
}

/** 1 where the film is free to lift, 0 on the welds and above the zip. */
float freeMask(vec2 p) {
  return smoothstep(0.0, 1.2, filmDepth(p));
}

/** 1 on the knurled welds: the seals and the zip band. */
float knurlMask(vec2 p) {
  float x = min(p.x, uSize.x - p.x) - uSeals.x;
  float bottom = uSize.y - uSeals.z - p.y;
  float top = uSeals.y - p.y;
  float band = smoothstep(-0.35, 0.35, p.y - bandTop()) *
    (1.0 - smoothstep(-0.35, 0.35, p.y - bandBottom()));
  return max(max(
    max(1.0 - smoothstep(-0.35, 0.35, x), 1.0 - smoothstep(-0.35, 0.35, bottom)),
    smoothstep(-0.35, 0.35, top)), band);
}

// ---------------------------------------------------------------- the zip

float zipSegment(int index) {
  return index < 0 || index >= ZIP_SEGMENTS ? 0.0 : uZipProfile[index];
}

/** How far the front track has dropped at x, in px (Catmull-Rom). */
float parting(float x) {
  float t = (x - uSeals.x) / (uSize.x - 2.0 * uSeals.x);
  float at = t * float(ZIP_SEGMENTS) - 0.5;
  if (at <= -1.0 || at >= float(ZIP_SEGMENTS)) {
    return 0.0;
  }
  int i = int(floor(at));
  float f = at - float(i);
  float p0 = zipSegment(i - 1);
  float p1 = zipSegment(i);
  float p2 = zipSegment(i + 1);
  float p3 = zipSegment(i + 2);
  float f2 = f * f;
  float f3 = f2 * f;
  float value = 0.5 * (2.0 * p1 + (p2 - p0) * f +
    (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f2 +
    (3.0 * p1 - p0 - 3.0 * p2 + p3) * f3);
  return max(value, 0.0) * uZip.z;
}

float panelParting(vec2 p) {
  if (uZipOpen <= 0.0) {
    return 0.0;
  }
  float spread = max(p.y - bandBottom(), 0.0) * LIP_SPREAD;
  return parting(p.x) * 0.375 +
    (parting(p.x - spread) + parting(p.x + spread)) * 0.25 +
    (parting(p.x - 2.0 * spread) + parting(p.x + 2.0 * spread)) * 0.0625;
}

/** Where the slit ends and the parted front half begins. */
float splitY(float x) {
  return zipMid() + parting(x);
}

/** How much of the front track's drop the film at material y follows. */
float follow(float y) {
  // A cantilever's deflection: all of it at the lip, none (and flat) where
  // the panel bends from.
  float s = 1.0 - clamp((y - zipMid()) / LIP_REACH, 0.0, 1.0);
  return s * s * (3.0 - s) * 0.5;
}

/**
 * The film's own coordinates under a point on the parted front panel:
 * inverts y = m + panelParting(m) * follow(m) with fixed-point steps.
 */
vec2 toFilm(vec2 p) {
  if (uZipOpen <= 0.0 || p.y <= zipMid() || p.y >= zipMid() + LIP_REACH) {
    return p;
  }
  float m = p.y;
  for (int k = 0; k < 3; k++) {
    vec2 material = vec2(p.x, max(m, zipMid()));
    m = p.y - panelParting(material) * follow(material.y);
  }
  return vec2(p.x, max(m, zipMid()));
}

// ---------------------------------------------------------------- noise

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float gnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash2(i), f);
  float b = dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// ---------------------------------------------------------------- heights

/**
 * A texture sampled with a cubic B-spline, in four bilinear taps: smooth
 * enough for finite-difference normals.
 */
float bspline(sampler2D tex, vec2 p, float cell, vec2 grid) {
  vec2 t = p / cell - 0.5;
  vec2 i = floor(t);
  vec2 f = t - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 h0 = (i - 1.0 + w1 / g0 + 0.5) / grid;
  vec2 h1 = (i + 1.0 + w3 / g1 + 0.5) / grid;
  float a = texture(tex, vec2(h0.x, h0.y)).r;
  float b = texture(tex, vec2(h1.x, h0.y)).r;
  float c = texture(tex, vec2(h0.x, h1.y)).r;
  float d = texture(tex, vec2(h1.x, h1.y)).r;
  return g0.y * (g0.x * a + g1.x * b) + g1.y * (g0.x * c + g1.x * d);
}

/** Film height from the simulation. */
float filmAt(vec2 p) {
  return bspline(uFilm, p, uCell, uGrid);
}

/** The baked folds, in px. The texture's texels sit on the grid points. */
float foldsAt(vec2 p) {
  float grey = bspline(uFolds, p + uFoldCell * 0.5, uFoldCell, uFoldGrid);
  return (grey * 255.0 - 128.0) / uFoldScale;
}

/**
 * The zip band across y: a raised strip of welded flange with crisp
 * shoulders, two rounded tracks and the interlock line between them.
 */
float bandHeight(float y) {
  float band = smoothstep(bandTop() - 0.9, bandTop() + 0.6, y) *
    (1.0 - smoothstep(bandBottom() - 0.6, bandBottom() + 0.9, y));
  float backTrack = exp(-sq((y - uZip.x) / 0.95));
  float frontTrack = exp(-sq((y - uZip.x - uZip.y) / 0.95));
  float interlock = exp(-sq((y - zipMid()) / 0.32));
  return band * 0.3 + (backTrack + frontTrack) * 0.45 - interlock * 0.22;
}

/** The loose header film between the top seal and the zip: soft folds. */
float headerHeight(vec2 p) {
  float top = uSeals.y;
  float bottom = bandTop();
  float t = clamp((p.y - top) / (bottom - top), 0.0, 1.0);
  // sin(PI) is a hair below zero, and pow of a negative is NaN.
  float lift = pow(max(sin(PI * t), 0.0), 1.4);
  // Squeezed along the zip: the folds run mostly across it.
  vec2 warp = vec2(gnoise(p * 0.03 + vec2(2.0, 5.0)), gnoise(p * 0.03 + vec2(8.0, 1.0)));
  vec2 q = vec2(p.x * 0.07, p.y * 0.035) + warp * 0.9;
  float folds = gnoise(q) + 0.45 * gnoise(q * 2.3 + vec2(4.0, 9.0));
  return lift * (0.4 + folds * 0.75);
}

/**
 * The laminate's shape at p: the puffed film and its folds, the header, the
 * zip band and the lip of a parting zip. The emboss is too fine for finite
 * differences and is shaded on its own.
 */
float macroHeight(vec2 p) {
  float split = splitY(p.x);
  bool isFront = p.y >= split;
  vec2 m = isFront ? toFilm(p) : p;
  float free = freeMask(m);
  float h = filmAt(p);

  // Folds baked from the cloth simulation, slackening as the air leaves.
  h += free * foldsAt(m) * FOLD_GAIN * (0.45 + 0.55 * puff());
  // A stiff laminate never lies quite flat: long, gentle undulations.
  h += free * gnoise(m * 0.016 + vec2(3.1, 0.7)) * 0.5;

  // The welds end in a pressed crease, and the film rises from it.
  float depth = filmDepth(m);
  h -= 0.28 * exp(-sq((depth - 0.4) / 0.5));

  if (m.y < bandTop() + 0.5) {
    h += headerHeight(m) * smoothstep(uSeals.y - 0.2, uSeals.y + 0.6, m.y);
    // The top seal's inner edge: a crisp pressed line.
    h -= 0.25 * exp(-sq((m.y - uSeals.y - 0.3) / 0.45));
  }
  float across = smoothstep(uSeals.x - 1.0, uSeals.x + 1.0, p.x) *
    smoothstep(uSeals.x - 1.0, uSeals.x + 1.0, uSize.x - p.x);
  h += bandHeight(m.y) * mix(0.6, 1.0, across);

  if (isFront && uZipOpen > 0.0 && m.y < zipMid() + LIP_REACH) {
    // The lip follows the track exactly; deeper film shares the bend
    // sideways rather than carrying a vertical crease down the panel.
    h += panelParting(m) * LIP_LIFT * follow(m.y) * across;
  }

  // A pressing fingertip: the simulation dents the film; this rounds it.
  vec2 toFinger = p - uFinger.xy;
  h -= uFinger.z * 0.6 * exp(-dot(toFinger, toFinger) / 300.0);
  return h;
}

/** Slope of the emboss at p: a diamond knurl of flat-faceted pyramids. */
vec2 knurlSlope(vec2 p, float pitch, float tilt) {
  vec2 diagonal = vec2(p.x + p.y, p.x - p.y) * 0.70710678 / pitch;
  vec2 f = fract(diagonal) - 0.5;
  vec2 a = abs(f);
  // Which facet: the diagonal farther from the apex wins, blended over a
  // narrow band so the ridges are rounded, not knife edges.
  float w = smoothstep(-0.07, 0.07, a.x - a.y);
  vec2 round_ = smoothstep(0.0, 0.08, a) * (1.0 - smoothstep(0.42, 0.5, a));
  vec2 su = -sign(f) * round_;
  vec2 du = su.x * vec2(1.0, 1.0) * 0.70710678;
  vec2 dv = su.y * vec2(1.0, -1.0) * 0.70710678;
  return tilt * mix(dv, du, w);
}

/** How much of the emboss can be drawn, by its pitch in device px. */
float embossResolved(float knurl) {
  float pitch = mix(EMBOSS_PITCH, KNURL_PITCH, knurl) * uPixel;
  return smoothstep(1.3, 2.6, pitch);
}

vec2 embossSlope(vec2 p, float knurl) {
  float resolved = embossResolved(knurl);
  float pitch = mix(EMBOSS_PITCH, KNURL_PITCH, knurl);
  float tilt = mix(EMBOSS_TILT, KNURL_TILT, knurl) * resolved;
  return knurlSlope(p, pitch, tilt);
}

// ---------------------------------------------------------------- light

float ggx(float nDotH, float alpha) {
  float a2 = alpha * alpha;
  float d = nDotH * nDotH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}

float smith(float nDotV, float nDotL, float alpha) {
  float k = alpha * 0.5;
  return (nDotV / (nDotV * (1.0 - k) + k)) * (nDotL / (nDotL * (1.0 - k) + k));
}

/**
 * Toward the key light from the bag, in 3D. Its azimuth alone flipped
 * round whenever the light passed over the bag's middle; the 3D direction
 * swings smoothly through overhead.
 */
vec3 keyDirection() {
  vec3 d = uKeyPos - vec3(uSize * 0.5, 0.0);
  float len = length(d);
  return len > 1e-3 ? d / len : vec3(0.0, 0.0, 1.0);
}

/**
 * The room the foil reflects: dark walls brighter on the key's side, a
 * dim ceiling, the window's softbox fixed overhead to the upper left and a
 * cool strip low on the far side. The key light is shaded on its own.
 */
vec3 environment(vec3 r, float roughness) {
  vec3 key = keyDirection();
  float w = 0.03 + roughness * 0.5;
  float toward = dot(r, key);
  float window = smoothstep(0.955 - w * 0.25, 0.99, dot(r, SOFTBOX));
  float ceiling = smoothstep(0.35 - w, 0.92, r.z);
  // The walls are never black: a tilted ridge still finds some of the room.
  vec3 room = vec3(0.07, 0.074, 0.08) + vec3(0.11) * sq(0.5 + 0.5 * toward);
  vec3 overhead = mix(vec3(0.2, 0.202, 0.21), vec3(0.42, 0.42, 0.43),
    clamp(0.5 + toward * 0.8, 0.0, 1.0));
  vec3 color = mix(room, overhead, ceiling);
  color += vec3(1.0, 0.99, 0.97) * window * 0.75;
  float strip = smoothstep(0.3, 0.7 + w, -toward) * smoothstep(0.1, 0.45, 1.0 - r.z);
  color += vec3(0.46, 0.52, 0.62) * strip * 0.5;
  return color * uEnv * uEnvTint;
}

/** A satin reflection: the room seen through a rough surface, five taps. */
vec3 roughEnvironment(vec3 r, float roughness) {
  vec3 t1 = normalize(cross(r, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
  vec3 t2 = cross(r, t1);
  float spread = roughness * 0.55;
  vec3 sum = environment(r, roughness);
  sum += environment(normalize(r + (t1 * 0.8 + t2 * 0.6) * spread), roughness);
  sum += environment(normalize(r + (-t1 * 0.6 + t2 * 0.8) * spread), roughness);
  sum += environment(normalize(r + (-t1 * 0.8 - t2 * 0.6) * spread), roughness);
  sum += environment(normalize(r + (t1 * 0.6 - t2 * 0.8) * spread), roughness);
  return sum * 0.2;
}

vec3 keySpecular(vec3 n, vec3 l, float alpha, vec3 f0) {
  float nDotL = max(dot(n, l), 0.0);
  float nDotV = max(n.z, 1e-3);
  if (nDotL <= 0.0) {
    return vec3(0.0);
  }
  vec3 h = normalize(l + VIEW);
  float vDotH = max(dot(VIEW, h), 0.0);
  vec3 fresnel = f0 + (1.0 - f0) * pow(1.0 - vDotH, 5.0);
  float spec = ggx(max(dot(n, h), 0.0), alpha) * smith(nDotV, nDotL, alpha) /
    (4.0 * nDotV * nDotL + 1e-4);
  return PI * spec * fresnel * nDotL * uKeyColor;
}

/** A highlight's top end, rolled off: bright, never blinding. */
vec3 soften(vec3 c) {
  return c / (1.0 + c * 0.6);
}

vec3 toLinear(vec3 c) {
  return pow(max(c, 0.0), vec3(2.2));
}

vec3 unpremultiply(vec4 texel) {
  return texel.a > 1e-3 ? toLinear(texel.rgb / texel.a) : vec3(0.0);
}

float shoulder(float x) {
  return x < 0.8 ? x : 0.8 + 0.2 * (1.0 - exp(-(x - 0.8) / 0.2));
}

// ---------------------------------------------------------------- night

// \`rigHeightColor\` (studio-rig-wgsl.ts): Turbo over 0..40px with a faint
// contour every 2px and a firmer one every 10px.
vec3 heightColor(float z) {
  float x = clamp(max(z, 0.0) / 40.0, 0.0, 1.0);
  vec4 v4 = vec4(1.0, x, x * x, x * x * x);
  vec2 v2 = v4.zw * v4.z;
  vec3 c = clamp(vec3(
    dot(v4, vec4(0.13572138, 4.61539260, -42.66032258, 132.13108234)) +
      dot(v2, vec2(-152.94239396, 59.28637943)),
    dot(v4, vec4(0.09140261, 2.19418839, 4.84296658, -14.18503333)) +
      dot(v2, vec2(4.27729857, 2.82956604)),
    dot(v4, vec4(0.10667330, 12.64194608, -60.58204836, 110.36276771)) +
      dot(v2, vec2(-89.90310912, 27.34824973))), 0.0, 1.0);
  float h = max(z, 0.0);
  float fine = abs(fract(h * 0.5 + 0.5) - 0.5);
  float coarse = abs(fract(h * 0.1 + 0.5) - 0.5);
  float line = max((1.0 - smoothstep(0.0, 0.07, fine)) * 0.14,
    (1.0 - smoothstep(0.0, 0.015, coarse)) * 0.32);
  return c * (1.0 - line);
}

float night() {
  return clamp(uStripA.w, 0.0, 1.0);
}

float stripFalloff(float distance) {
  return 1.0 / (1.0 + pow(distance * uRigScale / 1350.0, 1.5));
}

/**
 * The grazing horizon tube on the dome (\`rigStripDiffuseTap\` without its
 * top-face gradient): slopes turned toward it catch a broad sheen and the
 * flat face stays dark, as the folders' and ID-9's bodies do. With the
 * gradient the whole face lifted to a flat mid grey.
 */
vec3 stripSheen(vec3 pos, vec3 n) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec3 tap = mix(uStripA.xyz, uStripB.xyz, STRIP_T[i]);
    vec3 lv = tap - pos;
    float distance = length(lv);
    vec3 ld = lv / max(distance, 1e-4);
    float graze = 0.26 + 1.45 * pow(max(dot(n.xy, ld.xy), 0.0), 1.25);
    sum += mix(STRIP_COOL, STRIP_WARM, STRIP_T[i]) * STRIP_W[i] *
      max(dot(n, ld), 0.0) * graze * stripFalloff(distance);
  }
  return sum * uLook.rgb;
}

/**
 * A cut edge catching the tube (\`evalDirectionalCutRim\`): bright where the
 * edge faces it, nothing on the far side, so the back edges melt into the
 * dark like the folders' and ID-9's.
 */
vec3 stripRim(vec2 edgeN, vec3 pos) {
  float len = length(edgeN);
  if (len < 1e-4) {
    return vec3(0.0);
  }
  vec2 e = edgeN / len;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec3 tap = mix(uStripA.xyz, uStripB.xyz, STRIP_T[i]);
    vec2 to = tap.xy - pos.xy;
    float facing = max(dot(e, to / max(length(to), 1e-4)), 0.0);
    sum += mix(STRIP_COOL, STRIP_WARM, STRIP_T[i]) * STRIP_W[i] * facing * facing *
      stripFalloff(length(tap - pos));
  }
  return sum * uLook.rgb * 0.48 * (0.65 + 0.35 * clamp(uStripB.w, 0.0, 2.0));
}

// ---------------------------------------------------------------- inside

/**
 * What lies under the window: stickers resting loose on the metallised back
 * (their soft drop shadows on each other are baked into the contents), the
 * film floating a few px above them. Light reaches them only through the
 * window, so the foil around it shades them, offset by how high it floats.
 */
vec3 underFilm(vec2 p, vec2 filmP, float film, vec3 l, vec3 ambient) {
  vec2 slope = l.xy / max(l.z, 0.2);
  vec2 entry = filmP + slope * film;
  float soft = 0.8 + film * 0.25;
  float lit = clamp(0.5 - windowSdf(entry) / soft, 0.0, 1.0);
  float roomIn = 0.35 + 0.65 * clamp(0.5 - windowSdf(filmP) / (5.0 + film * 2.0), 0.0, 1.0);
  vec3 inside = ambient * roomIn * 1.2;
  vec3 key = uKeyColor * max(l.z, 0.0) * lit * 0.74;

  vec4 texel = texture(uContents, p / uSize);
  // The back panel is metallised on the inside too: satin silver in the
  // bag's own shade, rumpled by a few slow folds of its own.
  vec2 q = p * 0.014;
  float e = 0.05;
  float f0 = gnoise(q + vec2(11.3, 4.1));
  vec2 fold = vec2(
    gnoise(q + vec2(11.3 + e, 4.1)) - f0,
    gnoise(q + vec2(11.3, 4.1 + e)) - f0) / e * 0.22;
  vec3 bn = normalize(vec3(fold, 1.0));
  vec3 br = reflect(-VIEW, bn);
  // Inside the bag it is a dull mirror in the front's shade: an empty bag
  // under the lamp glowed white.
  vec3 back = BACK_ALBEDO * 0.2 * (key + inside) +
    FOIL_F0 * roughEnvironment(br, 0.62) * (0.25 + 0.4 * lit) * roomIn +
    soften(keySpecular(bn, l, 0.45, FOIL_F0) * KEY_SPECULAR * 0.6) * lit;
  if (texel.a < 1e-3) {
    return back;
  }
  vec3 albedo = unpremultiply(texel);
  vec3 sticker = albedo * (key + inside);
  // Laminated vinyl: a little gloss of its own.
  sticker += keySpecular(VIEW, l, 0.16, vec3(0.04)) * lit * 0.6;
  return mix(back, sticker, texel.a);
}

/**
 * Down into the bag through the parted zip: the metallised inside of the
 * back panel, curving away under the back track, lit by what falls in over
 * the track and sinking into shadow under the lifted front lip.
 */
vec3 slitInside(vec2 p, vec3 l, vec3 ambient) {
  float drop = max(splitY(p.x) - zipMid(), 1e-3);
  float t = clamp((p.y - zipMid()) / drop, 0.0, 1.0);
  float mouth = clamp(drop / uZip.z, 0.0, 1.0);
  // The wall turns from facing the opening to lying flat inside.
  vec3 wall = normalize(vec3(0.0, -mix(1.4, 0.15, t), 1.0));
  vec3 wr = reflect(-VIEW, wall);
  vec3 silver = FOIL_F0 * roughEnvironment(wr, 0.45) +
    keySpecular(wall, l, 0.32, FOIL_F0) * KEY_SPECULAR +
    BACK_ALBEDO * ambient * 0.2;
  // A wider mouth lets more light in; deeper, less of it reaches.
  float light = mix(1.0, 0.1, smoothstep(0.0, 1.0, t)) * (0.3 + 0.7 * mouth);
  vec3 color = silver * light * 0.6;
  // The back track's inner edge, and the contact shadow under the lip.
  color *= 0.55 + 0.45 * smoothstep(0.0, 0.12, t);
  color *= 1.0 - 0.7 * smoothstep(0.72, 1.0, t);
  return color;
}

// ---------------------------------------------------------------- main

void main() {
  vec2 p = vLocal;
  float sdf = bagSdf(p);
  float coverage = clamp(0.5 - sdf * uPixel, 0.0, 1.0);
  float split = splitY(p.x);
  float drop = split - zipMid();
  if (uLayer > 0.5) {
    // Only what lies below the parting zip: the front half of the band on.
    coverage *= clamp((p.y - (split - 0.35)) * uPixel + 0.5, 0.0, 1.0);
  }
  if (coverage <= 0.0) {
    outColor = vec4(0.0);
    return;
  }
  bool isFront = p.y >= split;
  // The film's own coordinates: the emboss, print and window travel with it.
  vec2 m = isFront ? toFilm(p) : p;

  float h = macroHeight(p);
  float e = 0.6;
  vec2 grad = vec2(
    macroHeight(p + vec2(e, 0.0)) - macroHeight(p - vec2(e, 0.0)),
    macroHeight(p + vec2(0.0, e)) - macroHeight(p - vec2(0.0, e))) / (2.0 * e);
  vec3 n = normalize(vec3(-grad, 1.0));
  // Normals pass: the film's dome and folds as colour, as the WebGPU
  // surfaces draw theirs.
  if (uLook.w > 0.5 && uLook.w < 1.5) {
    outColor = vec4((n * 0.5 + 0.5) * coverage, coverage);
    return;
  }

  vec3 l = normalize(uKeyPos - vec3(p, h));
  // Clay pass: the dome and folds in the matte clay the WebGPU surfaces use
  // (\`rigClayColor\`), lit by the same key.
  if (abs(uLook.w - 2.0) < 0.5) {
    float clayNight = night();
    float sky = 0.55 + 0.45 * n.z;
    vec3 hv = normalize(l + VIEW);
    float key = mix(0.5, 0.9, clayNight);
    float sheen = pow(max(dot(n, hv), 0.0), 40.0) * 0.12 * key;
    vec3 clay = vec3(0.9, 0.885, 0.86) *
      (mix(0.52, 0.3, clayNight) * sky + key * max(dot(n, l), 0.0)) + sheen;
    outColor = vec4(clamp(clay, 0.0, 1.0) * coverage, coverage);
    return;
  }
  vec3 ambient = uAmbient;
  float inWindow = clamp(0.5 - windowSdf(m) * uPixel, 0.0, 1.0);
  // Albedo, occlusion, height (\`rigDebugColor\` in the WebGPU surfaces):
  // the foil's silver, its ink and the pile seen through the window; the
  // film has no baked AO, so occlusion is open; and the film's height field,
  // so a press or the sealed air's dome reads as contours.
  if (uLook.w > 2.5) {
    vec3 debug;
    if (abs(uLook.w - 3.0) < 0.5) {
      vec3 albedo = vec3(0.80, 0.81, 0.83);
      vec4 ink = texture(uPrint, m / uSize);
      albedo = mix(albedo, ink.a > 1e-3 ? unpremultiply(ink) : albedo, ink.a);
      vec4 pile = texture(uContents, p / uSize);
      vec3 under = mix(vec3(0.80, 0.81, 0.83), pile.a > 1e-3 ? pile.rgb / pile.a : vec3(0.0), pile.a);
      debug = mix(albedo, under, inWindow);
    } else if (abs(uLook.w - 4.0) < 0.5) {
      debug = vec3(1.0);
    } else {
      debug = heightColor(h);
    }
    outColor = vec4(debug * coverage, coverage);
    return;
  }

  // Satin foil under a matte lacquer. The emboss is shaded at four
  // rotated-grid points in the pixel and averaged, so its diamonds stay
  // crisp without crawling; what it cannot resolve becomes roughness.
  float knurl = knurlMask(m);
  float resolved = embossResolved(knurl);
  float roughness = mix(0.56, 0.46, resolved);
  float alpha = mix(0.58, 0.48, resolved);
  vec3 foil = vec3(0.0);
  vec3 mn = n;
  for (int i = 0; i < 4; i++) {
    vec2 offset = RGSS[i] / uPixel;
    vec2 micro = embossSlope(m + offset, knurl);
    vec3 sn = normalize(vec3(-grad - micro, 1.0));
    vec3 sr = reflect(-VIEW, sn);
    float sDotV = max(sn.z, 1e-3);
    vec3 fresnelF = FOIL_F0 + (1.0 - FOIL_F0) * pow(1.0 - sDotV, 5.0);
    foil += fresnelF * environment(sr, roughness) +
      soften(keySpecular(sn, l, alpha, FOIL_F0) * KEY_SPECULAR);
    if (i == 0) {
      mn = sn;
    }
  }
  foil *= 0.25;
  // The lacquer: a thin diffuse layer that lifts the shadows a little.
  foil += 0.06 * (uKeyColor * max(dot(n, l), 0.0) * 0.8 + ambient);
  float nightMix = night();
  vec3 sheen = vec3(0.0);
  if (nightMix > 0.001) {
    sheen = stripSheen(vec3(p, h), n);
    foil += FOIL_F0 * sheen * NIGHT_SHEEN * nightMix;
  }

  // Print: dead-matte black ink, laid over the emboss.
  vec4 print = texture(uPrint, m / uSize);
  if (print.a > 1e-3) {
    vec3 albedo = unpremultiply(print);
    vec3 printed = albedo * (uKeyColor * max(dot(mn, l), 0.0) * 0.9 + ambient);
    printed += keySpecular(mn, l, 0.55, vec3(0.03)) * 0.12;
    foil = mix(foil, printed, print.a);
  }

  // Clear window: glossy PET floating over the pile, no emboss.
  vec3 color = foil;
  if (inWindow > 0.0) {
    float film = filmAt(p);
    vec3 r = reflect(-VIEW, n);
    float nDotV = max(n.z, 1e-3);
    float fresnel = FILM_F0 + (1.0 - FILM_F0) * pow(1.0 - nDotV, 5.0);
    vec3 clear = underFilm(p, m, film, l, ambient) * (1.0 - fresnel) +
      fresnel * environment(r, 0.05) +
      soften(keySpecular(n, l, 0.045, vec3(FILM_F0)) * 0.04) +
      0.012 * (ambient + uKeyColor * 0.25);
    color = mix(foil, clear, inWindow);
  }
  // The metallisation ends in a fine dark line around the window.
  float ws = windowSdf(m);
  float line = 1.0 - smoothstep(0.0, 0.9, abs(ws));
  color *= 1.0 - 0.22 * line;
  if (nightMix > 0.001 && abs(ws) < 2.5) {
    // The foil's cut edge around the window: it faces into the window.
    vec2 wg = vec2(
      windowSdf(m + vec2(0.5, 0.0)) - windowSdf(m - vec2(0.5, 0.0)),
      windowSdf(m + vec2(0.0, 0.5)) - windowSdf(m - vec2(0.0, 0.5)));
    float edge = 1.0 - smoothstep(0.35, 1.25, abs(ws - 0.5));
    color += edge * stripRim(-wg, vec3(p, h)) * NIGHT_WINDOW_RIM * nightMix;
  }

  // The slit of a parted zip shows the inside of the bag.
  if (drop > 0.05) {
    float slit = smoothstep(zipMid() - 0.3, zipMid() + 0.3, p.y) *
      (1.0 - smoothstep(split - 0.3, split + 0.3, p.y));
    color = mix(color, slitInside(p, l, ambient), slit);
    // The cut edge of the parted front track catches a line of light.
    float lip = exp(-sq((p.y - split - 0.45) / 0.45)) * smoothstep(0.0, 1.5, drop);
    color += lip * 0.3 * (ambient + uKeyColor * max(l.z, 0.0) * 0.5);
  }

  // The die-cut edge catches a thin line of light.
  float rim = 1.0 - smoothstep(0.0, 1.3, -sdf);
  color += rim * 0.1 * (ambient + uKeyColor * max(l.z, 0.0) * 0.4) * (1.0 - 0.7 * nightMix);
  if (nightMix > 0.001 && sdf > -NIGHT_HALO_REACH) {
    vec2 sg = vec2(
      bagSdf(p + vec2(0.5, 0.0)) - bagSdf(p - vec2(0.5, 0.0)),
      bagSdf(p + vec2(0.0, 0.5)) - bagSdf(p - vec2(0.0, 0.5)));
    vec3 catchLight = stripRim(sg, vec3(p, h));
    // A crisp hairline on the die-cut edge, and the light it pipes a few px
    // into the seal, as the folders' rims glow.
    float hairline = 1.0 - smoothstep(0.2, 1.0, -sdf);
    float halo = exp(sdf / NIGHT_HALO_WIDTH);
    color += catchLight * (hairline * NIGHT_RIM + halo * NIGHT_HALO) * nightMix;
  }

  color = vec3(shoulder(color.r), shoulder(color.g), shoulder(color.b));
  color = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(color * coverage, coverage);
}
`;
