#version 300 es
// PLACEHOLDER: a moving color blend so the scaffold has something visibly alive.
// This uses time on purpose. The real aura shader (build step 3) will not, because
// the same recipe must always render the same picture. Delete this file then.
precision highp float;

uniform vec2 uResolution;
uniform float uTime;

out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  float aspect = uResolution.x / uResolution.y;
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  // Three soft glows drifting in slow circles.
  vec2 a = vec2(cos(uTime * 0.7), sin(uTime * 0.5)) * 0.35;
  vec2 b = vec2(cos(uTime * 0.4 + 2.0), sin(uTime * 0.6 + 1.0)) * 0.4;
  vec2 c = vec2(cos(uTime * 0.5 + 4.0), sin(uTime * 0.3 + 3.0)) * 0.3;

  float ga = exp(-3.0 * dot(p - a, p - a));
  float gb = exp(-3.0 * dot(p - b, p - b));
  float gc = exp(-3.0 * dot(p - c, p - c));

  vec3 base = vec3(0.96, 0.93, 0.89);
  vec3 col = base;
  col = mix(col, vec3(0.78, 0.07, 0.18), ga * 0.9);
  col = mix(col, vec3(0.95, 0.60, 0.55), gb * 0.8);
  col = mix(col, vec3(0.99, 0.82, 0.60), gc * 0.7);

  outColor = vec4(col, 1.0);
}
