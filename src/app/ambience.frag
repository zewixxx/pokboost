#version 300 es
// Givre en haut à gauche, braise en bas à droite : deux nappes de lumière qui dérivent. Plus il fait chaud, plus la braise gagne.
precision highp float;
uniform vec2 size;
uniform float time, heat, day;
out vec4 color;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 p = gl_FragCoord.xy / size;
  float wide = size.x / size.y;
  vec2 q = vec2(p.x * wide, p.y);
  float drift = time * 0.05;
  float a = noise(q * 1.5 + vec2(drift, -drift * 0.6));
  float b = noise(q * 2.2 + a * 1.7 + vec2(-drift * 0.7, drift * 0.5));
  vec2 far = vec2(min(wide, 1.7) * 0.66, 1.0);
  float cold = pow(smoothstep(1.25, 0.0, length((p - vec2(0.1, 1.05)) * far)), 1.7) * (0.45 + 0.9 * b);
  float hot = pow(smoothstep(0.66 + 0.62 * heat, 0.0, length((p - vec2(0.9, -0.08)) * far)), 1.6) * (0.4 + 1.0 * a) * (0.3 + 0.9 * heat);
  float ice = cold * mix(0.165, 0.34, day);
  // Plafond doux : même au plus chaud, un texte discret posé sur la page garde un contraste de 4,5.
  float room = mix(0.285 - ice, 0.215, day);
  float ember = room * (1.0 - exp(-hot * mix(0.36, 0.46, day) / room));
  vec3 light = ice * mix(vec3(0.32, 0.82, 0.92), vec3(0.62, 0.9, 0.95), day) + ember * mix(vec3(1.0, 0.36, 0.14), vec3(1.0, 0.66, 0.46), day);
  color = vec4(light, ice + ember);
}
