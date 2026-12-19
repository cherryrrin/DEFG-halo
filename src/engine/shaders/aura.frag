#version 300 es
// The aura. Every pixel is worked out on its own from the recipe's numbers: no clock, no
// window size, no neighbours (so a big export can be drawn in tiles later).
precision highp float;
precision highp int;

uniform vec2 uResolution;   // artboard size in pixels
uniform vec2 uOffset;       // where this drawing starts inside the artboard (tiling later)
uniform vec3 uBase;
uniform vec3 uRamp[16];
uniform vec2 uCenter;
uniform vec2 uHalf;
uniform float uRadius;
uniform float uRetention;
uniform vec2 uRotation;     // cos, sin
uniform float uSpread;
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

// The palette, looked up from 0 (inside the shape) to 1 (outer edge of the glow).
vec3 rampAt(float t) {
  float x = clamp(t, 0.0, 1.0) * 15.0;
  int i = int(min(floor(x), 14.0));
  return mix(uRamp[i], uRamp[i + 1], x - float(i));
}

void main() {
  vec2 px = gl_FragCoord.xy + uOffset;
  vec2 p = px - uCenter;

  // Gentle seeded wobble so the edges feel organic.
  p += warpOffset(px, uWarpSeed) * uWarpAmount;

  // Into the shape's own (rotated) space.
  vec2 local = vec2(uRotation.x * p.x + uRotation.y * p.y, -uRotation.y * p.x + uRotation.x * p.y);
  float dist = roundedBox(local, uHalf, uRadius);
  // Retention blends the round falloff with the shape-keeping one.
  dist = mix(dist, scaledBox(local, uHalf, uRadius), uRetention);

  vec3 lab = srgbToOklab(uBase);

  // Outermost halo first, so the inner glow sits on top.
  for (int k = 5; k >= 0; k--) {
    if (k >= uLayers) continue;
    float fk = float(k);
    float reach = uSpread * (1.0 + 0.7 * fk);
    // Each halo wobbles a little differently.
    float d = dist;
    if (k > 0) d += (warpOffset(px + fk * 97.0, uWarpSeed + uint(k)).x) * uWarpAmount * 0.5;
    float t = clamp(d / reach, 0.0, 1.0);
    // Soft falloff: full strength at the shape, easing to nothing at the edge of the reach.
    float falloff = 1.0 - smoothstep(0.0, 1.0, t);
    falloff *= falloff;
    float weight = 1.0 / (1.0 + 0.85 * fk);
    float a = falloff * weight;
    lab = mix(lab, srgbToOklab(rampAt(t)), a);
  }

  // A soft light from one side, only where the glow is. The position along the light's
  // direction gives a smooth ramp with no seam (a direction-from-center would pinch).
  float reach = max(uHalf.x, uHalf.y) + 0.5 * uSpread;
  float facing = clamp(dot(p, uLightDir) / reach, -1.0, 1.0);
  float lit = smoothstep(mix(0.5, -1.0, uLightSoftness), 1.0, facing);
  float lightMask = 1.0 - smoothstep(0.0, 1.0, clamp(dist / (uSpread * 1.3), 0.0, 1.0));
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
