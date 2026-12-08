// Lights the folded Tiny Toronto street map's cover: one flat printed panel
// whose cut paper edge rolls over within a couple of px. The canvas lies over
// the cover image (darkening it and adding light), overhanging it by a small
// margin.
//
// The cover used to borrow the rim of a Cycles bake that folds the whole sheet
// into a 2 x 3 grid of panels; where that grid's creases met the rim they drew
// half-width fold marks along the top and bottom of a cover that has none.

struct MapUniforms {
  // xy: map cover size in local px (120, 272), z: intensity (0..1), w: margin in local px.
  size: vec4f,
  // xyz: lamp/horizon position in local px (z = height above surface), w: receiverZ in local px.
  light: vec4f,
  // x: corner radius in local px, yzw: unused.
  params: vec4f,
  // World-consistent StudioRig in surface-local px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto the map.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> map: MapUniforms;

// How far in from the cut the paper's edge rolls over (local px).
const EDGE_ROLL_PX: f32 = 1.6;
// The horizon light on the cover: a glow hugging its tube-facing edges and a
// faint wash across it (local px). One wide fall-off on a cover this narrow
// lit a bright band down its left side.
const EDGE_GLOW_REACH: f32 = 6.0;
const EDGE_WASH_REACH: f32 = 300.0;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  let margin = map.size.w;
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  out.local = corner * (map.size.xy + vec2f(margin * 2.0)) - vec2f(margin);
  return out;
}

const LAMP_COLOR = vec3f(1.0, 0.97, 0.92);
const CUT_EDGE_WARM = vec3f(1.0, 0.93, 0.74);
const SHADOW_TINT = vec3f(0.11, 0.14, 0.23);
const NOCTURNE_SHADOW_TINT = vec3f(0.008, 0.016, 0.031);
const SHADOW_DEPTH = 1.16;
const PULP_WAVELENGTH = 1.9;
const PULP_HEIGHT = 0.045;

fn hash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

fn noised(p: vec2f) -> vec3f {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let du = 6.0 * f * (1.0 - f);
  let a = hash(i);
  let b = hash(i + vec2f(1.0, 0.0));
  let c = hash(i + vec2f(0.0, 1.0));
  let d = hash(i + vec2f(1.0, 1.0));
  let k = a - b - c + d;
  return vec3f(
    a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y,
    du * vec2f(b - a + k * u.y, c - a + k * u.x),
  );
}

fn resolved(size: f32, footprint: f32) -> f32 {
  return smoothstep(1.0, 2.5, size / max(footprint, 1e-4));
}

// Subtle fine paper-pulp tooth so grazing light catches micro-grain alongside
// the Cycles accordion creases without obscuring map typography.
fn pulpSlope(p: vec2f, footprint: f32) -> vec2f {
  var slope = vec2f(0.0);
  var amplitude = 0.55;
  var wavelength = PULP_WAVELENGTH;
  var offset = vec2f(41.7, 19.3);
  for (var i = 0; i < 2; i++) {
    let n = noised(p / wavelength + offset);
    slope += amplitude * n.yz / wavelength * resolved(wavelength, footprint);
    wavelength /= 2.03;
    amplitude *= 0.5;
    offset += vec2f(17.1, 9.2);
  }
  return slope * PULP_HEIGHT;
}

fn roundedBox(p: vec2f, size: vec2f, radius: f32) -> f32 {
  let half = size * 0.5;
  let q = abs(p - half) - half + vec2f(radius);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  let p = in.local;
  let footprint = max(fwidth(p.x), fwidth(p.y));
  let size = map.size.xy;
  let intensity = map.size.z;
  let radius = map.params.x;
  let nocturne = clamp(map.rig.stripA.w, 0.0, 1.0);

  let sd = roundedBox(p, size, radius);
  let coverage = clamp(0.5 - sd, 0.0, 1.0);

  // Outward direction of the nearest cut edge, from the rounded box's field.
  let eps = 0.45;
  let edgeGrad = vec2f(
    roundedBox(p + vec2f(eps, 0.0), size, radius) - roundedBox(p - vec2f(eps, 0.0), size, radius),
    roundedBox(p + vec2f(0.0, eps), size, radius) - roundedBox(p - vec2f(0.0, eps), size, radius),
  );
  let outward = edgeGrad / max(length(edgeGrad), 0.0001);
  // The face is flat; only the cut edge rolls over toward the desk.
  let roll = smoothstep(-EDGE_ROLL_PX, 0.0, sd);
  let nxy = outward * roll * 0.62;
  let nz = sqrt(max(1.0 - dot(nxy, nxy), 0.0));

  let pulp = pulpSlope(p, footprint);
  let n = normalize(vec3f(nxy - pulp, max(nz, 0.08)));
  let v = vec3f(0.0, 0.0, 1.0);
  // Normals pass: the sheet's own surface, opaque over the printed map.
  if (rigIsNormalsPass(map.rig)) {
    return vec4f(rigNormalColor(n) * coverage, coverage);
  }
  if (rigIsClayPass(map.rig)) {
    return vec4f(rigClayColor(map.rig, n, vec3f(p, 0.0), map.light.xyz) * coverage, coverage);
  }

  let lamp = map.light.xyz;
  let toLight = lamp - vec3f(p, 0.0);
  let dist = length(toLight);
  let l = toLight / max(dist, 0.0001);
  let flatLight = normalize(lamp - vec3f(p, 0.0));
  let falloffSpan = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturne);
  let falloff = 1.0 / (1.0 + pow(dist / max(falloffSpan, 1.0), 2.0));
  let rShadow = evalReceiverShadowNocturne(p, map.light.w, lamp, map.casters, nocturne);
  // The printed map under this canvas is the sheet's albedo, so the albedo
  // pass draws nothing over it.
  if (rigIsDebugPass(map.rig)) {
    if (rigPassIs(map.rig, 3.0)) {
      return vec4f(0.0);
    }
    let debug = rigDebugColor(map.rig, vec3f(1.0), 1.0 - rShadow.y, map.light.w);
    return vec4f(debug * coverage, coverage);
  }

  // Desk Lamp path (preserved for nocturne == 0).
  var lampTone = 1.0;
  var lampLightRgb = vec3f(0.0);
  if (nocturne < 0.999) {
    let lHorizLen = length(l.xy);
    let lDir = l.xy / max(lHorizLen, 1e-4);
    let grazing = smoothstep(0.08, 0.68, 1.0 - max(l.z, 0.0));
    let halfVec = normalize(l + v);
    let nh = max(dot(n, halfVec), 0.0);
    let cutTop = (1.0 - smoothstep(0.0, 2.0, p.y)) * smoothstep(-1.0, 0.5, p.y);
    let cutRight = (1.0 - smoothstep(0.0, 2.0, size.x - p.x)) * smoothstep(-1.0, 0.5, size.x - p.x);
    let cutRim = evalCutEdgeRim(vec2f(cutRight, -cutTop), lDir, grazing, 0.0);
    let foldRim = evalCutEdgeRim(nxy * 0.72, lDir, grazing, 0.0);
    let delta = (max(dot(n, l), 0.0) - flatLight.z) * rShadow.x;
    lampTone = clamp(0.975 + delta * 1.25 * falloff, 0.45, 1.0);
    let lampSheen = (pow(nh, 34.0) * 0.16 + pow(nh, 10.0) * 0.045) * 0.35 * falloff * rShadow.x;
    let lampEdgeCatch = (cutRim * 0.16 + foldRim * 0.07) * falloff * rShadow.x;
    lampLightRgb = LAMP_COLOR * (lampSheen + lampEdgeCatch);
  }

  // Nocturne 2-light dark-studio Linear-HDR + AgX path. The horizon light
  // rakes in over the cover's tube-facing edges and fades across the print,
  // as it does across the folder covers: the far side sinks into the room,
  // the near side keeps the litho yellow, and the cut catches a warm line.
  var nocturneTone = lampTone;
  var nocturneSpec = lampLightRgb;
  if (nocturne > 0.001 && coverage > 0.001) {
    let studio = evalNocturneIrradiance(
      p,
      map.light.w,
      n,
      v,
      map.rig,
      0.48,
      vec3f(0.038),
      rShadow.x,
    );
    let stripDir = rigStripDir2D(p, map.rig);
    let edgeDistance = rigEdgeLitDistance(p, vec2f(0.0), size, stripDir);
    let wash = exp(-edgeDistance / EDGE_WASH_REACH) * rShadow.x;
    let glow = exp(-edgeDistance / EDGE_GLOW_REACH) * rShadow.x;
    // Grey paper under the rig, as a luminance multiplier over the print.
    let paperLin = studio.diffuse * 0.42 + (RIG_STRIP_MID * rigStripTint(map.rig)) * (wash * 0.10 + glow * 0.26);
    let baseSrgb = rigToneMapLinearToSrgb(paperLin);
    nocturneTone = clamp(dot(baseSrgb, vec3f(0.2126, 0.7152, 0.0722)), 0.22, 0.80);

    // A warm line along the tube-facing cut, a faint one along the others.
    let edgeBand = smoothstep(-1.15, -0.10, sd) * coverage;
    var cutRimHdr = vec3f(0.0);
    if (edgeBand > 0.001) {
      let farLine = (RIG_STRIP_MID * rigStripTint(map.rig)) * 0.018 * (0.4 + 0.6 * rShadow.x);
      cutRimHdr = (evalDirectionalCutRim(edgeGrad, p, map.light.w, map.rig, rShadow.x) * 1.5 + farLine)
        * edgeBand
        * rigSrgbToLinear(CUT_EDGE_WARM);
    }

    let addedHdr = studio.specular * 0.48 + cutRimHdr;
    nocturneSpec = max(
      rigToneMapLinearToSrgb(paperLin + addedHdr) - baseSrgb,
      vec3f(0.0),
    );
  }

  let tone = mix(lampTone, nocturneTone, nocturne);
  let litAdded = mix(lampLightRgb, nocturneSpec, nocturne);
  let shadowTint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);

  let paperDark = (1.0 - tone) * intensity;
  let neighborDark = min(rShadow.y * intensity * SHADOW_DEPTH, 1.0);
  let darkOnPaper = clamp(1.0 - (1.0 - paperDark) * (1.0 - neighborDark), 0.0, 1.0);
  let lightRgb = clamp(litAdded * intensity, vec3f(0.0), vec3f(1.0));
  let lightBright = max(lightRgb.r, max(lightRgb.g, lightRgb.b));
  let onPaperAlpha = clamp(max(darkOnPaper, lightBright), 0.0, 1.0);
  let onPaperRgb = min(
    lightRgb + shadowTint * (neighborDark * (1.0 - lightBright)),
    vec3f(onPaperAlpha),
  );

  let alpha = clamp(onPaperAlpha * coverage, 0.0, 1.0);
  let rgb = min(onPaperRgb * coverage, vec3f(alpha));
  return vec4f(rgb, alpha);
}
