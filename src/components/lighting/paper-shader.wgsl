// Lights one sheet of paper under the desk lamp: its surface texture and a
// curled corner or edge. The canvas covers the paper and darkens it with
// black at 1 - tone, which is multiplying it by the grey tone, so the shading
// falls on the DOM paper and its printed text alike. It overhangs the paper
// by a margin, where the curl's shadow falls on the desk.
//
// Both passes blend normally rather than with mix-blend-mode: a blend mode
// makes the compositor render the paper's whole group into its own pass
// each time the canvas changes, which took a fifth of the lamp's GPU time.
// Units are the paper's untransformed CSS px ("local px").
//
// Every texture layer returns the slope of its relief directly (rather than
// a height to difference), which keeps layers cheap to stack. The static
// relief (pulp, fibres, wrinkles) is baked once per sheet into `reliefMap`
// via `fsBake` and sampled once per frame in `fs`; curl and lighting remain
// per-frame. The pattern ideas (curling fibres from noise, faceted wrinkles)
// follow Paper Shaders' paper-texture (paper.design, Apache-2.0); here they
// become real relief lit by the desk lamp.

struct Paper {
  size: vec2f,
  radius: f32,
  // 0 leaves the DOM paper untouched, 1 is the full lamp.
  intensity: f32,
  // xyz: lamp position in local px; z is its height above the paper.
  // w: how far the canvas overhangs the paper on each side, in local px.
  light: vec4f,
  seed: vec2f,
  // Height the curl lifts the paper, in local px.
  curl: f32,
  // 0: a sheet curling at one corner, 1: a sticky note lifting at its foot.
  kind: f32,
  curlCorner: vec2f,
  curlRadius: f32,
  // Scales every texture layer's relief.
  relief: f32,
  // How much of each layer: x pulp, y fibres, z wrinkles; w is this sheet's
  // top height above z = 0 in local px (for neighbor proxy shadows).
  texture: vec4f,
  // x: how glossy the coating is (photo paper); y: 0 for the shading pass,
  // 1 for the gloss pass (light added over the sheet); zw: unused.
  finish: vec4f,
  // World-consistent StudioRig in surface-local px.
  rig: StudioRig,
  // Up to 4 elevated neighbor proxies casting soft shadows onto this sheet.
  casters: array<ShadowCaster, 4>,
}

@group(0) @binding(0) var<uniform> paper: Paper;
@group(0) @binding(1) var reliefMap: texture_2d<f32>;
@group(0) @binding(2) var reliefSampler: sampler;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> VertexOut {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  var out: VertexOut;
  out.position = vec4f(corner * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
  let margin = paper.light.w;
  out.local = corner * (paper.size + vec2f(margin * 2.0)) - vec2f(margin);
  return out;
}

const TAU = 6.2831853;
const LAMP_COLOR = vec3f(1.0, 0.97, 0.92);
// Shadows lean cool: where the warm lamp is blocked, only the room's light
// is left. A tint darkens less than black, so its opacity is raised to keep
// shadows as deep. Both match the DOM shadows (lamp-shadow.ts).
const SHADOW_TINT = vec3f(0.11, 0.14, 0.23);
const NOCTURNE_SHADOW_TINT = vec3f(0.008, 0.016, 0.031);
const SHADOW_DEPTH = 1.16;
// The curl's shadow is capped like every other lamp shadow (lamp-shadow.ts).
const MAX_SHADOW_REACH = 1.6;

// Sizes and heights below are in local px. Real paper texture is far finer
// than a pixel at rest; these keep it a fine tooth that reads under the lamp.
const PULP_WAVELENGTH = 1.6;
const PULP_HEIGHT = 0.06;
// Fibres: thin threads along a noise field's isolines, which curl.
const FIBRE_WAVELENGTH = 16.0;
const FIBRE_WIDTH = 0.35;
const FIBRE_HEIGHT = 0.1;
// Wrinkles: faceted cells, each tilted its own way, with soft creases.
const WRINKLE_CELL = 46.0;
const WRINKLE_TILT = 0.05;
const CREASE_SOFTNESS = 0.07;

fn hash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

fn hash2(p: vec2f) -> vec2f {
  return vec2f(hash(p), hash(p + vec2f(19.19, 7.31)));
}

fn rotate(v: vec2f, angle: f32) -> vec2f {
  let c = cos(angle);
  let s = sin(angle);
  return vec2f(c * v.x - s * v.y, s * v.x + c * v.y);
}

// Value noise and its gradient: (value, d/dx, d/dy).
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

// How much of a feature `size` local px across survives when one device
// pixel covers `footprint` local px. Finer detail would only alias into
// coarse noise, so it fades out, and returns as the camera zooms in.
fn resolved(size: f32, footprint: f32) -> f32 {
  return smoothstep(1.0, 2.5, size / footprint);
}

// Pressed pulp: an even, isotropic tooth.
fn pulpSlope(p: vec2f, footprint: f32) -> vec2f {
  var slope = vec2f(0.0);
  var amplitude = 0.5;
  var wavelength = PULP_WAVELENGTH;
  var offset = paper.seed;
  for (var i = 0; i < 3; i++) {
    let n = noised(p / wavelength + offset);
    slope += amplitude * n.yz / wavelength * resolved(wavelength, footprint);
    wavelength /= 2.03;
    amplitude *= 0.5;
    offset += vec2f(17.1, 9.2);
  }
  return slope * PULP_HEIGHT;
}

// Fibres: where smooth noise crosses one half, its isoline curls through the
// sheet; a thin ridge along it reads as a thread. Each layer turns and
// shrinks, and a second noise thins the threads out into patches.
// Returns the slope and how much thread covers the point.
fn fibreSlope(p: vec2f, footprint: f32) -> vec3f {
  var slope = vec2f(0.0);
  var cover = 0.0;
  var wavelength = FIBRE_WAVELENGTH;
  for (var i = 0; i < 3; i++) {
    let angle = f32(i) * 0.8 + paper.seed.x;
    let q = rotate(p, angle) / wavelength + paper.seed + vec2f(f32(i) * 7.3, 0.0);
    let n = noised(q);
    let gradient = max(length(n.yz), 0.15);
    let offset = n.x - 0.5;
    // Distance to the isoline in px, from the noise and its gradient.
    let across = abs(offset) / gradient * wavelength / FIBRE_WIDTH;
    let ridge = exp(-across * across);
    let clump = smoothstep(0.5, 0.8, noised(q * 0.37 + vec2f(3.1, 8.7)).x);
    let fade = resolved(FIBRE_WIDTH * 2.0, footprint) * clump;
    // d(ridge)/dq along the noise gradient, turned back into the sheet's axes.
    let along = -2.0 * across * ridge * sign(offset) / (FIBRE_WIDTH / wavelength)
      * n.yz / gradient;
    slope += rotate(along, -angle) / wavelength * fade;
    cover += ridge * fade;
    wavelength /= 1.7;
  }
  return vec3f(slope * FIBRE_HEIGHT, cover);
}

// One layer of facets: the nearest cell's tilt, eased into the next cell's
// across a soft crease on the border between them.
fn facetSlope(p: vec2f, cell: f32, salt: f32) -> vec2f {
  let v = p / cell;
  let base = floor(v);
  var near = 9.0;
  var second = 9.0;
  var nearSite = vec2f(0.0);
  var secondSite = vec2f(0.0);
  var nearTilt = vec2f(0.0);
  var secondTilt = vec2f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let c = base + vec2f(f32(x), f32(y));
      let site = c + 0.1 + 0.8 * hash2(c + paper.seed * 13.0 + salt);
      let toSite = v - site;
      let squared = dot(toSite, toSite);
      let random = hash2(c * 1.7 + paper.seed.yx + salt + 5.3);
      let tilt = vec2f(cos(random.x * TAU), sin(random.x * TAU)) * mix(0.3, 1.0, random.y);
      if (squared < near) {
        second = near;
        secondSite = nearSite;
        secondTilt = nearTilt;
        near = squared;
        nearSite = site;
        nearTilt = tilt;
      } else if (squared < second) {
        second = squared;
        secondSite = site;
        secondTilt = tilt;
      }
    }
  }
  let toBorder = (second - near) / (2.0 * max(length(nearSite - secondSite), 1e-4));
  let blend = smoothstep(0.0, CREASE_SOFTNESS, toBorder);
  let middle = 0.5 * (nearTilt + secondTilt);
  return middle + (nearTilt - middle) * blend;
}

fn wrinkleSlope(p: vec2f, footprint: f32) -> vec2f {
  let coarse = facetSlope(p, WRINKLE_CELL, 0.0);
  let fine = facetSlope(p + vec2f(31.7, 11.3), WRINKLE_CELL / 2.3, 17.0)
    * resolved(WRINKLE_CELL * CREASE_SOFTNESS, footprint);
  return (coarse + 0.45 * fine) * WRINKLE_TILT;
}

// Curl height and its slope.
fn curlField(p: vec2f) -> vec3f {
  var t = 0.0;
  var dt = vec2f(0.0);
  if (paper.kind < 0.5) {
    // Paper only bends one way: the corner rolls up around a line across the
    // diagonal, like a cylinder, rather than rising as a dome.
    let toward = sign(paper.curlCorner - paper.size * 0.5) * 0.70710678;
    t = 1.0 - dot(paper.curlCorner - p, toward) / paper.curlRadius;
    dt = toward / paper.curlRadius;
  } else {
    t = (p.y - (paper.size.y - paper.curlRadius)) / paper.curlRadius;
    dt = vec2f(0.0, 1.0 / paper.curlRadius);
  }
  let lift = clamp(t, 0.0, 1.0);
  let bending = select(0.0, 1.0, t > 0.0 && t < 1.0);
  // Flat until the bend, then rising ever faster toward the edge.
  return vec3f(
    paper.curl * lift * lift * lift,
    paper.curl * 3.0 * lift * lift * bending * dt,
  );
}

// Signed distance to the paper's rounded rectangle.
fn roundedBox(p: vec2f) -> f32 {
  let half = paper.size * 0.5;
  let q = abs(p - half) - half + vec2f(paper.radius);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - paper.radius;
}

// Static paper relief is baked once into an rgba8unorm texture (RG = packed
// slope, B = packed fibre cover). At footprint 1.0 the combined pulp and
// wrinkle slopes stay under 0.085 (and under 0.24 even at footprint 0.5), so
// +/-0.25 never clips while keeping 8-bit quantization below half a shade
// level. 128/255 sits on an exact byte so zero slope round-trips without bias
// and matches the 1x1 neutral dummy texture ([128, 128, 0, 255]).
const MAX_TEXTURE_SLOPE = 0.25;
const MAX_FIBRE_COVER = 3.0;
const ZERO_OFFSET = 128.0 / 255.0;
// Matches LitPaper's maxPixelScale: 1 (one backing pixel per local CSS px).
const BAKE_FOOTPRINT = 1.0;

@fragment
fn fsBake(in: VertexOut) -> @location(0) vec4f {
  let p = in.local;
  var texture = vec2f(0.0);
  var fibreCover = 0.0;
  if (paper.texture.x > 0.0) {
    texture += paper.texture.x * pulpSlope(p, BAKE_FOOTPRINT);
  }
  if (paper.texture.y > 0.0) {
    let fibres = fibreSlope(p, BAKE_FOOTPRINT);
    texture += paper.texture.y * fibres.xy;
    fibreCover = fibres.z;
  }
  if (paper.texture.z > 0.0) {
    texture += paper.texture.z * wrinkleSlope(p, BAKE_FOOTPRINT);
  }
  let packedSlope = clamp(
    texture / (2.0 * MAX_TEXTURE_SLOPE) + vec2f(ZERO_OFFSET),
    vec2f(0.0),
    vec2f(1.0),
  );
  return vec4f(
    packedSlope,
    clamp(fibreCover / MAX_FIBRE_COVER, 0.0, 1.0),
    1.0,
  );
}

// Albedo, occlusion, height. The page under this canvas is the sheet's
// albedo (this shader only lights it), so the albedo pass draws nothing.
fn paperDebug(rShadow: vec2f, height: f32, coverage: f32) -> vec4f {
  if (rigPassIs(paper.rig, 3.0)) {
    return vec4f(0.0);
  }
  let debug = rigDebugColor(paper.rig, vec3f(1.0), 1.0 - rShadow.y, height);
  return vec4f(debug * coverage, coverage);
}

@fragment
fn fs(in: VertexOut) -> @location(0) vec4f {
  let p = in.local;
  let curl = curlField(p);
  let nocturne = clamp(paper.rig.stripA.w, 0.0, 1.0);

  let lamp = paper.light.xyz;
  let l = normalize(lamp - vec3f(p, curl.x));
  let lampDistance = length(lamp - vec3f(p, 0.0));
  // A distant lamp lights the paper less, so its relief shows less.
  let falloffSpan = mix(lamp.z * 1.9, max(lamp.z * 6.4, 900.0), nocturne);
  let falloff = 1.0 / (1.0 + pow(lampDistance / max(falloffSpan, 1.0), 2.0));
  let sd = roundedBox(p);
  let coverage = clamp(0.5 - sd, 0.0, 1.0);
  // Neighbours shade the sheet at its flat height, not its curl's: a card
  // lying on this one rests 3.5px above it (queryReceiverProxies), so a
  // corner curling 8-14px rose through it and the card's shadow vanished
  // across the curl (About lying on the resume).
  let rShadow = evalReceiverShadowNocturne(
    p,
    paper.texture.w,
    lamp,
    paper.casters,
    nocturne,
  );
  let shadowTint = mix(SHADOW_TINT, NOCTURNE_SHADOW_TINT, nocturne);
  let v = vec3f(0.0, 0.0, 1.0);

  // Crisp ~1px single-sided cut-paper edge glint strictly on horizon-facing
  // edges (exact 0.0 on opposite edges so far borders melt cleanly into the desk).
  let edgeBand = smoothstep(-1.05, -0.12, sd) * coverage;
  var cutRimHdr = vec3f(0.0);
  if (nocturne > 0.001 && edgeBand > 0.001) {
    let eps = 0.45;
    let edgeGrad = vec2f(
      roundedBox(p + vec2f(eps, 0.0)) - roundedBox(p - vec2f(eps, 0.0)),
      roundedBox(p + vec2f(0.0, eps)) - roundedBox(p - vec2f(0.0, eps)),
    );
    cutRimHdr = evalDirectionalCutRim(
      edgeGrad,
      p,
      paper.texture.w + curl.x,
      paper.rig,
      rShadow.x,
    ) * edgeBand;
  }

  if (paper.finish.y > 0.5) {
    // Single-pass normal-blend for coated prints: warm gloss where lit, cool
    // darkening where an elevated neighbor blocks the desk lamp. In Nocturne
    // mode, evaluates StudioRig Linear-HDR + 45° softbox reflection + understated
    // optical cut-edge glint on the horizon-facing photo border.
    let n = normalize(vec3f(-curl.yz, 1.0));
    if (rigIsNormalsPass(paper.rig)) {
      return vec4f(rigNormalColor(n) * coverage, coverage);
    }
    if (rigIsClayPass(paper.rig)) {
      return vec4f(rigClayColor(paper.rig, n, vec3f(p, 0.0), lamp) * coverage, coverage);
    }
    if (rigIsDebugPass(paper.rig)) {
      return paperDebug(rShadow, paper.texture.w + curl.x, coverage);
    }
    // At night the curl's tilt is left out of the studio light: a lifted
    // corner turned toward the softbox and horizon and glowed as a broad
    // patch on dark stock. Its lift still reads through its desk shadow.
    let nightN = vec3f(0.0, 0.0, 1.0);
    var lampGloss = vec3f(0.0);
    if (nocturne < 0.999) {
      let halfway = normalize(l + v);
      let nh = max(dot(n, halfway), 0.0);
      let reflection = (pow(nh, 90.0) * 0.32 + pow(nh, 12.0) * 0.05) * rShadow.x;
      lampGloss = LAMP_COLOR * reflection * paper.finish.x * falloff;
    }
    var glossColor = lampGloss;
    if (nocturne > 0.001 && coverage > 0.001) {
      let studioPhoto = evalNocturneIrradiance(
        p,
        paper.texture.w + curl.x,
        nightN,
        v,
        paper.rig,
        0.16,
        vec3f(0.045),
        rShadow.x,
      );
      let sbPhoto = evalStudioSoftboxDir(nightN, v, paper.rig.softbox.xyz, 0.16);
      let photoHdr = (
        studioPhoto.specular * 0.85
        + vec3f(0.90, 0.95, 1.0) * sbPhoto * 0.08 * (0.35 + 0.65 * rShadow.x)
        + cutRimHdr * 0.55
      ) * paper.finish.x;
      let photoBase = vec3f(0.16);
      let nocturneGloss = max(
        rigToneMapLinearToSrgb(photoBase + photoHdr) - rigToneMapLinearToSrgb(photoBase),
        vec3f(0.0),
      );
      glossColor = mix(lampGloss, nocturneGloss, nocturne);
    }
    let gloss = glossColor * paper.intensity * coverage;
    let shadowDarken = clamp(rShadow.y * paper.intensity * coverage, 0.0, 1.0);
    let bright = max(gloss.r, max(gloss.g, gloss.b));
    let alpha = clamp(max(bright, min(shadowDarken * SHADOW_DEPTH, 1.0)), 0.0, 1.0);
    let rgb = min(gloss + shadowTint * (shadowDarken * SHADOW_DEPTH * (1.0 - bright)), vec3f(alpha));
    return vec4f(rgb, alpha);
  }

  let margin = paper.light.w;
  let uv = (p + vec2f(margin)) / (paper.size + vec2f(margin * 2.0));
  let relief = textureSampleLevel(reliefMap, reliefSampler, uv, 0.0);
  let texture = (relief.xy - vec2f(ZERO_OFFSET)) * (2.0 * MAX_TEXTURE_SLOPE);
  let fibreCover = relief.z * MAX_FIBRE_COVER;
  let slope = curl.yz + texture * paper.relief;
  let n = normalize(vec3f(-slope, 1.0));
  if (rigIsNormalsPass(paper.rig)) {
    return vec4f(rigNormalColor(n) * coverage, coverage);
  }
  if (rigIsClayPass(paper.rig)) {
    return vec4f(rigClayColor(paper.rig, n, vec3f(p, 0.0), lamp) * coverage, coverage);
  }
  if (rigIsDebugPass(paper.rig)) {
    return paperDebug(rShadow, paper.texture.w + curl.x, coverage);
  }
  // Nocturne lights the fibres but not the curl's tilt (see the print branch).
  let nightN = normalize(vec3f(-texture * paper.relief, 1.0));

  let flatLight = normalize(lamp - vec3f(p, 0.0));
  // The change in light against flat paper, not their ratio: dividing by
  // the flat term multiplied the grain up to 12x under grazing light.
  let delta = (max(dot(n, l), 0.0) - flatLight.z) * rShadow.x;
  // Fibres sit denser in the sheet and read faintly even in flat light.
  let fibreTint = 1.0 - 0.03 * paper.texture.y * fibreCover;
  // White paper cannot get brighter than white, so flat paper sits a touch
  // below it and only faces turned to the lamp reach full white.
  let shade = clamp((0.975 + delta * 1.4 * falloff) * fibreTint, 0.0, 1.0);
  let tone = mix(1.0, shade, paper.intensity);
  let neighborVal = min(rShadow.y * paper.intensity * SHADOW_DEPTH, 1.0);

  // In Nocturne mode the underlying archival/sticky paper is dark (#10141d /
  // nocturnal stock) with no CSS border: render physical raking paper relief
  // via evalNocturneIrradiance and a razor-sharp 1px single-sided cut rim on
  // the horizon-facing bottom & left edges while far edges vanish cleanly.
  let lampPaperDark = 1.0 - tone;
  var nocturneCreaseDark = 0.0;
  var nocturneLight = vec3f(0.0);
  if (nocturne > 0.001 && coverage > 0.001) {
    let studioN = evalNocturneIrradiance(
      p,
      paper.texture.w + curl.x,
      nightN,
      v,
      paper.rig,
      0.56,
      vec3f(0.035),
      rShadow.x,
    );
    let studioFlat = evalNocturneIrradiance(
      p,
      paper.texture.w,
      v,
      v,
      paper.rig,
      0.56,
      vec3f(0.035),
      rShadow.x,
    );
    let reliefDiff = max(studioN.directDiffuse - studioFlat.directDiffuse, vec3f(0.0));
    let reliefSpec = max(studioN.specular - studioFlat.specular, vec3f(0.0));
    let negRelief = max(dot(studioFlat.directDiffuse - studioN.directDiffuse, vec3f(0.333)), 0.0);
    nocturneCreaseDark = clamp(negRelief * 0.52 + max(-delta, 0.0) * 0.05 * falloff, 0.0, 0.20)
      * paper.intensity;

    let fibreHighlight = reliefDiff * 0.36
      + reliefSpec * 0.32
      + studioN.directDiffuse * (0.02 + 0.025 * fibreCover * paper.texture.y);
    let softboxMask = evalStudioSoftboxDir(nightN, v, paper.rig.softbox.xyz, 0.58);
    let paperSheen = vec3f(0.90, 0.94, 1.0) * softboxMask * 0.014 * (0.35 + 0.65 * rShadow.x);
    let paperHdr = fibreHighlight + paperSheen + cutRimHdr * 0.45;
    let darkPaperBase = vec3f(0.042, 0.046, 0.056);
    nocturneLight = max(
      rigToneMapLinearToSrgb(darkPaperBase + paperHdr) - rigToneMapLinearToSrgb(darkPaperBase),
      vec3f(0.0),
    ) * nocturne;
  }
  let paperDarkVal = mix(lampPaperDark, nocturneCreaseDark, nocturne);

  // Shadow of the lifted curl on the desk beside the paper: find the paper
  // point above this desk point as seen from the lamp, at the curl's height.
  let edge = clamp(p, vec2f(0.0), paper.size);
  let lift = curlField(edge).x;
  let toward = lamp.xy - p;
  let maxReachMult = mix(MAX_SHADOW_REACH, 3.8, nocturne);
  let softness = 1.0 + lift * (0.6 + nocturne * 0.2);
  let rawReach = min(
    length(toward) * lift / max(lamp.z - lift, 1.0),
    lift * maxReachMult,
  );
  let reach = mix(rawReach, min(rawReach, max(margin - softness - 1.5, 0.0)), nocturne);
  let shift = toward * reach / max(length(toward), 0.0001);
  let occluded = smoothstep(softness, -softness, roundedBox(p + shift));
  let marginFade = mix(1.0, 1.0 - smoothstep(max(margin - 4.0, 0.0), margin, max(sd, 0.0)), nocturne);
  let shadow = occluded * marginFade * smoothstep(0.0, 2.0, lift)
    * mix(0.06 + 0.16 * falloff, 0.20 + 0.22 * falloff, nocturne) * paper.intensity;

  // Premultiplied normal blend: Lamp mode darkens white paper; Nocturne mode
  // illuminates dark archival paper while keeping receiver & curl shadows deep.
  let darkOnPaper = clamp(1.0 - (1.0 - paperDarkVal) * (1.0 - neighborVal), 0.0, 1.0);
  let lightRgb = clamp(nocturneLight * paper.intensity, vec3f(0.0), vec3f(1.0));
  let lightBright = max(lightRgb.r, max(lightRgb.g, lightRgb.b));
  let onPaperAlpha = clamp(max(darkOnPaper, lightBright), 0.0, 1.0);
  let onPaperRgb = min(
    lightRgb + shadowTint * (neighborVal * (1.0 - lightBright)),
    vec3f(onPaperAlpha),
  );
  let offPaper = (1.0 - coverage) * min(shadow * SHADOW_DEPTH, 1.0);
  let alpha = clamp(onPaperAlpha * coverage + offPaper, 0.0, 1.0);
  let rgb = min(onPaperRgb * coverage + shadowTint * offPaper, vec3f(alpha));
  return vec4f(rgb, alpha);
}
