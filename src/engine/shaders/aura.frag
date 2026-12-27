#version 300 es
// The aura. Every pixel is worked out on its own from the recipe's numbers: no clock, no
// window size, no neighbours (so a big export can be drawn in tiles later).
precision highp float;
precision highp int;

uniform vec2 uResolution;   // artboard size in pixels
uniform vec2 uOffset;       // where this drawing starts inside the artboard (tiling later)
uniform vec3 uBase;
uniform int uBgGradient;    // 1 = the background is a gradient (its colors are in the ramp texture's last row)
uniform vec2 uBgDir;
uniform float uBgExtent;

#define MAX_SHAPES 6
uniform int uShapeCount;
uniform vec4 uShapeA[MAX_SHAPES];  // center x, center y, rotation cos, rotation sin
uniform vec4 uShapeB[MAX_SHAPES];  // type-specific sizes (see shapeDistance)
uniform vec4 uShapeC[MAX_SHAPES];  // type, retention, spread, opacity
uniform vec4 uShapeD[MAX_SHAPES];  // reference size, type-specific extras
uniform sampler2D uRampTex;        // each shape's glow colors: 256 samples a row, one row per shape, then one row for a gradient background
uniform vec2 uLightCenter;
uniform float uLightReach;
uniform int uLayers;
uniform float uWarpAmount;
uniform float uWarpScale;
uniform uint uWarpSeed;
uniform vec2 uWarpShift;
uniform vec2 uLightDir;
uniform float uLightSoftness;
uniform float uLightIntensity;
uniform float uGrainAmount;
uniform float uGrainSize;
uniform uint uGrainSeed;
uniform uint uDitherSeed;

out vec4 outColor;

// ---- whole-number hashing (same answer on every graphics card, unlike sin tricks) ----
uint hashU(uint x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  x ^= x >> 16;
  return x;
}
uint hash2(ivec2 p, uint seed) {
  return hashU(uint(p.x) * 0x1b873593u ^ hashU(uint(p.y) + seed * 0x9e3779b9u));
}
float rand01(uint h) {
  return float(h >> 8) * (1.0 / 16777216.0);
}

// Smooth value noise, 0..1.
float valueNoise(vec2 p, uint seed) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(i);
  float a = rand01(hash2(c, seed));
  float b = rand01(hash2(c + ivec2(1, 0), seed));
  float d = rand01(hash2(c + ivec2(0, 1), seed));
  float e = rand01(hash2(c + ivec2(1, 1), seed));
  return mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
}

// Two octaves of noise as an offset vector, -1..1 per axis.
vec2 warpOffset(vec2 p, uint seed) {
  vec2 q = (p + uWarpShift) / uWarpScale + 64.0;
  float nx = valueNoise(q, seed) * 0.65 + valueNoise(q * 2.1 + 7.3, seed + 11u) * 0.35;
  float ny = valueNoise(q + 31.7, seed + 5u) * 0.65 + valueNoise(q * 2.1 - 4.1, seed + 17u) * 0.35;
  return vec2(nx, ny) * 2.0 - 1.0;
}

// Distance from p to a rounded box centered at the origin (negative inside).
float roundedBox(vec2 p, vec2 halfSize, float r) {
  vec2 q = abs(p) - halfSize + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Shape-keeping distance: how much bigger (or smaller) a copy of the shape would have to be
// for its edge to pass through p. Its contours
// are scaled copies of the shape, so proportions and corner roundness survive the fade.
// Equals the ordinary distance for a circle or a square.
float scaledBox(vec2 p, vec2 halfSize, float r) {
  vec2 a = abs(p);
  // Scale at which the straight sides reach p.
  float s = max(a.x / halfSize.x, a.y / halfSize.y);
  vec2 c = halfSize - r;               // center of the corner arc
  vec2 u = a / max(s, 1e-6);           // where that scaled box's edge is hit
  if (r > 0.0 && u.x > c.x && u.y > c.y) {
    // In the corner: solve |a - s*c| = s*r for s (the far hit of the ray on the arc).
    float B = dot(a, c);
    float C = dot(a, a);
    float A = dot(c, c) - r * r;
    s = C / max(B + sqrt(max(B * B - A * C, 0.0)), 1e-6);
  }
  // Measured against the shape's average half-size, so the glow reaches a bit further on
  // the long side and a bit less on the short side instead of ballooning one way.
  return (s - 1.0) * sqrt(halfSize.x * halfSize.y);
}

// ---- the shape types. p is in the shape's own space (centered, rotated), in pixels.
// Each returns a distance that is negative inside. B holds the type's sizes:
//   box      B = (half width, half height, corner radius)
//   ellipse  B = (half width, half height)
//   capsule  B = (half of the straight part, end radius)
//   ring     B = (radius, half thickness)
//   arc      B = (radius, half thickness, sin and cos of half the sweep)
//   polygon  B = (circumradius, rounding, number of sides)
//   blob     B = (radius, lump 2, lump 3, lump 5), D = (_, angle 2, angle 3, angle 5)
float sdEllipse(vec2 p, vec2 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k1 < 1e-6 ? -min(r.x, r.y) : k0 * (k0 - 1.0) / k1;
}

float sdArc(vec2 p, vec2 sc, float ra, float rb) {
  p.x = abs(p.x);
  return ((sc.y * p.x > sc.x * p.y) ? length(p - sc * ra) : abs(length(p) - ra)) - rb;
}

float sdPolygon(vec2 p, float r, float rounding, float n) {
  float an = 3.14159265 / n;
  float rr = r - rounding / cos(an);
  vec2 acs = vec2(cos(an), sin(an));
  float bn = mod(atan(p.x, p.y), 2.0 * an) - an;
  p = length(p) * vec2(cos(bn), abs(sin(bn)));
  p -= rr * acs;
  p.y += clamp(-p.y, 0.0, rr * acs.y);
  return length(p) * sign(p.x) - rounding;
}

float sdBlob(vec2 p, vec4 B, vec4 D) {
  float a = atan(p.y, p.x);
  float r = B.x * (1.0 + B.y * cos(2.0 * a + D.y) + B.z * cos(3.0 * a + D.z) + B.w * cos(5.0 * a + D.w));
  return (length(p) - r) * 0.75;
}

float shapeDistance(int type, vec2 p, vec4 B, vec4 D) {
  if (type == 0) return roundedBox(p, B.xy, B.z);
  if (type == 1) return sdEllipse(p, B.xy);
  if (type == 2) return length(p - vec2(clamp(p.x, -B.x, B.x), 0.0)) - B.y;
  if (type == 3) return abs(length(p) - B.x) - B.y;
  if (type == 4) return sdArc(p, B.zw, B.x, B.y);
  if (type == 5) return sdPolygon(p, B.x, B.y, B.z);
  return sdBlob(p, B, D);
}

// Shape-keeping distance for every type except the box (which has an exact formula).
// Finds the scale s at which a copy of the shape, grown or shrunk around its center, has
// its edge through p, then reports how far that is from 1, in pixels of the shape's size.
float scaledGeneric(int type, vec2 p, vec4 B, vec4 D, float f) {
  float len = length(p);
  if (len < 1e-3) return f;
  float s = 1.0;
  for (int i = 0; i < 8; i++) {
    vec2 q = p / s;
    float lq = length(q);
    float denom = max(lq - shapeDistance(type, q, B, D), 0.02 * lq);
    s = clamp(len / denom, 0.02, 8.0);
  }
  float kept = sign(f) * abs(s - 1.0) * D.x;
  // A ring or an arc is not solid around its center: the hole (and an arc's open side) is
  // not part of the shape, so keeping the shape must never make that glow dimmer than the
  // plain round glow. Otherwise the hole would go black.
  if ((type == 3 || type == 4) && f > 0.0) kept = min(kept, f);
  return kept;
}

// ---- OKLab, so layers and light mix without going muddy ----
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

vec3 srgbToOklab(vec3 srgb) {
  vec3 c = toLinear(srgb);
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;
  l = pow(l, 1.0 / 3.0); m = pow(m, 1.0 / 3.0); s = pow(s, 1.0 / 3.0);
  return vec3(
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s);
}
vec3 oklabToSrgb(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  vec3 c = vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
  return toSrgb(clamp(c, 0.0, 1.0));
}

// A shape's glow colors, looked up from 0 (core) to 1 (outer fade). Each sample is
// (OKLab L, a, b, opacity), already blended on the CPU, so no color math happens here.
// The mix between two samples is done by hand so it works on any graphics card.
vec4 rampAt(int shape, float t) {
  float x = clamp(t, 0.0, 1.0) * 255.0;
  int i = int(min(floor(x), 254.0));
  return mix(texelFetch(uRampTex, ivec2(i, shape), 0),
             texelFetch(uRampTex, ivec2(i + 1, shape), 0), x - float(i));
}

void main() {
  vec2 px = gl_FragCoord.xy + uOffset;

  // Gentle seeded wobble so the edges feel organic. All shapes share the same wobble.
  vec2 wobble = warpOffset(px, uWarpSeed) * uWarpAmount;

  // The background under the glow: a solid color, or a gradient read from the last ramp row.
  vec3 baseLab;
  if (uBgGradient == 1) {
    float bt = clamp(dot(px - 0.5 * uResolution, uBgDir) / uBgExtent + 0.5, 0.0, 1.0);
    baseLab = rampAt(MAX_SHAPES, bt).rgb;
  } else {
    baseLab = srgbToOklab(uBase);
  }
  vec3 lab = baseLab;
  // How much the glow acts as emitted light (its lightness is added, screen-like) instead of a
  // tint (lightness mixed toward the glow's), by the background's lightness. The color itself
  // always mixes toward the glow's, so overlapping glows never overshoot into neon. Pure black and light backgrounds take
  // the tint path, which on black already looks like light, so those are unchanged.
  float emit = smoothstep(0.02, 0.18, baseLab.x) * (1.0 - smoothstep(0.35, 0.75, baseLab.x));
  float lightMask = 0.0;

  // Shapes in order, each on top of the last.
  for (int i = 0; i < MAX_SHAPES; i++) {
    if (i >= uShapeCount) break;
    vec4 A = uShapeA[i];
    vec4 B = uShapeB[i];
    vec4 C = uShapeC[i];
    vec4 D = uShapeD[i];
    int type = int(C.x + 0.5);
    float retention = C.y;
    float spread = C.z;
    float opacity = C.w;

    vec2 p = (px - A.xy) + wobble;
    // Into the shape's own (rotated) space.
    vec2 local = vec2(A.z * p.x + A.w * p.y, -A.w * p.x + A.z * p.y);
    float dist = shapeDistance(type, local, B, D);
    // Retention blends the round falloff with the shape-keeping one.
    if (retention > 0.0) {
      float kept = type == 0 ? scaledBox(local, B.xy, B.z) : scaledGeneric(type, local, B, D, dist);
      dist = mix(dist, kept, retention);
    }

    // Outermost halo first, so the inner glow sits on top.
    for (int k = 5; k >= 0; k--) {
      if (k >= uLayers) continue;
      float fk = float(k);
      float reach = spread * (1.0 + 0.7 * fk);
      // Each halo wobbles a little differently.
      float d = dist;
      if (k > 0) d += (warpOffset(px + fk * 97.0 + float(i) * 53.0, uWarpSeed + uint(k) + uint(i) * 7u).x) * uWarpAmount * 0.5;
      float t = clamp(d / reach, 0.0, 1.0);
      // Soft falloff: full strength at the shape, easing to nothing at the edge of the reach.
      float falloff = 1.0 - smoothstep(0.0, 1.0, t);
      falloff *= falloff;
      float weight = 1.0 / (1.0 + 0.85 * fk);
      float a = falloff * weight * opacity;
      vec4 glow = rampAt(i, t);
      float cover = a * glow.a;
      vec3 tint = mix(lab, glow.rgb, cover);
      if (emit > 0.0) {
        vec3 light = vec3(1.0 - (1.0 - lab.x) * (1.0 - cover * glow.x), tint.yz);
        tint = mix(tint, light, emit);
      }
      lab = tint;
    }
    float mask = (1.0 - smoothstep(0.0, 1.0, clamp(dist / (spread * 1.3), 0.0, 1.0))) * opacity;
    lightMask = max(lightMask, mask);
  }

  // A soft light from one side, only where the glow is. The position along the light's
  // direction gives a smooth ramp with no seam (a direction-from-center would pinch).
  vec2 lp = (px - uLightCenter) + wobble;
  float facing = clamp(dot(lp, uLightDir) / uLightReach, -1.0, 1.0);
  float lit = smoothstep(mix(0.5, -1.0, uLightSoftness), 1.0, facing);
  lab.x += uLightIntensity * 0.3 * lit * lightMask;
  lab.yz *= 1.0 - 0.3 * uLightIntensity * lit * lightMask;

  vec3 col = oklabToSrgb(lab);

  // Film grain: one speck per grain-size block, centered on zero.
  ivec2 cell = ivec2(floor(px / uGrainSize));
  float g = rand01(hash2(cell, uGrainSeed)) + rand01(hash2(cell + ivec2(7919, 104729), uGrainSeed)) - 1.0;
  col += g * uGrainAmount * 0.16;

  // Dither: a tiny seeded noise, a bit under one 8-bit step, so smooth gradients don't band.
  ivec2 pc = ivec2(floor(px));
  float n = rand01(hash2(pc, uDitherSeed)) + rand01(hash2(pc + ivec2(31, 17), uDitherSeed ^ 0x5bd1e995u)) - 1.0;
  col += n / 255.0;

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
