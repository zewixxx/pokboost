#version 300 es
// L'emblème taillé dans une pierre : relief tiré de la distance au contour, éclairé depuis le pointeur.
// La chaleur monte depuis la base ; un carreau allumé rayonne, un carreau éteint n'est qu'une arête de verre.
precision highp float;
uniform vec2 size, light;
uniform vec3 lit;
uniform float time, heat, day;
uniform sampler2D relief; // distance au contour du pique, négative dedans
uniform vec2 field;       // origine et largeur du relief
uniform vec4 kites[3];    // carreaux : haut, milieu, bas, demi-largeur
out vec4 color;

vec3 flux(float t) {
  t = clamp(t, 0.0, 1.0) * 4.0;
  /* Sur fond clair, le nacre fonce un peu pour rester visible. */
  vec3 ice = mix(vec3(0.46, 0.89, 0.93), vec3(0.24, 0.72, 0.78), day), pearl = mix(vec3(0.95, 0.98, 1.0), vec3(0.74, 0.85, 0.9), day), peach = vec3(1.0, 0.86, 0.74), ember = vec3(1.0, 0.53, 0.26), fire = vec3(1.0, 0.25, 0.11);
  return t < 1.0 ? mix(ice, pearl, t) : t < 2.0 ? mix(pearl, peach, t - 1.0) : t < 3.0 ? mix(peach, ember, t - 2.0) : mix(ember, fire, t - 3.0);
}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float spade(vec2 p) { return texture(relief, (p - field.x) / field.y).r; }
float kite(vec2 p, vec4 k) {
  float x = abs(p.x - 32.0);
  return max(dot(vec2(x, p.y - k.x), normalize(vec2(k.y - k.x, -k.w))), dot(vec2(x, p.y - k.z), normalize(vec2(k.z - k.y, k.w))));
}
float shape(vec2 p, int part) { return part == 0 ? spade(p) : kite(p, kites[part - 1]); }

/* Une facette : couleur de base, lumière du haut, reflets de studio, arête vive. */
vec3 facet(vec2 p, int part, float d, vec3 base, float glow) {
  float e = 0.6;
  vec2 slope = vec2(shape(p + vec2(e, 0), part) - shape(p - vec2(e, 0), part), shape(p + vec2(0, e), part) - shape(p - vec2(0, e), part)) / (2.0 * e);
  vec3 n = normalize(vec3(slope * 0.82, 1.0));
  vec3 sun = normalize(vec3(-0.55 + light.x * 0.9, -0.75 + light.y * 0.9, 0.72));
  float lambert = max(0.0, dot(n, sun));
  vec3 mirror = reflect(vec3(0.0, 0.0, -1.0), n);
  float band = smoothstep(0.16, 0.0, abs(mirror.y + 0.52 - light.y * 0.25)) + 0.6 * smoothstep(0.1, 0.0, abs(mirror.x + 0.62 - light.x * 0.4));
  float spark = pow(max(0.0, dot(reflect(-sun, n), vec3(0.0, 0.0, 1.0))), 26.0);
  float edge = smoothstep(1.5, 0.0, -d);
  float deep = smoothstep(0.0, 9.0, -d);
  /* Dans l'ombre, la teinte fonce mais reste vive : la pierre est colorée dans la masse. */
  vec3 shade = mix(base * base * 0.6, base * 1.12, smoothstep(0.0, 0.92, lambert));
  vec3 body = mix(shade, base * (1.0 + 0.25 * deep), glow);
  return body + vec3(0.9, 0.97, 1.0) * (band * 0.16 + spark * 0.55) * (1.0 - 0.5 * glow) + mix(vec3(0.75, 0.95, 1.0), vec3(1.0, 0.8, 0.6), clamp(p.y / 60.0, 0.0, 1.0)) * edge * 0.3;
}

void main() {
  float unit = size.y / 112.0;
  vec2 p = vec2((gl_FragCoord.x - size.x * 0.5) / unit + 32.0, (size.y - gl_FragCoord.y) / unit - 6.0);
  float smooth_ = 0.75 / unit;
  float breath = 0.5 + 0.5 * sin(time * 1.7);
  vec3 rgb = vec3(0.0);
  float alpha = 0.0;

  /* Halo froid derrière la pointe, chaud derrière la base. */
  float around = max(0.0, spade(p));
  float halo = exp(-around * 0.16);
  float warm = clamp((p.y - 12.0) / 40.0, 0.0, 1.0);
  vec3 air = mix(vec3(0.42, 0.86, 0.94), vec3(1.0, 0.4, 0.16), warm);
  /* Le halo s'éteint avant le bord de l'image. */
  vec2 border = min(gl_FragCoord.xy, size - gl_FragCoord.xy) / unit;
  float air_ = halo * mix(0.16, 0.12 + 0.3 * heat, warm) * (0.85 + 0.15 * breath) * smoothstep(0.0, 16.0, min(border.x, border.y));
  rgb += air * air_;
  alpha += air_;

  /* Panache : la chaleur s'échappe vers le bas, en ondes de choc. */
  float power = (lit.x + lit.y + lit.z) / 3.0;
  float below = p.y - 40.0;
  if (below > 0.0 && power > 0.0) {
    float x = (p.x - 32.0) + (noise(vec2(p.y * 0.12 - time * 1.5, 3.0)) - 0.5) * 3.0;
    float width = 4.5 + below * 0.1;
    float flame = exp(-x * x / (width * width)) * smoothstep(0.0, 12.0, below) * smoothstep(66.0, 26.0, below);
    flame *= 0.55 + 0.6 * noise(vec2(x * 0.35, p.y * 0.2 - time * 3.2));
    float plume = flame * power * (0.3 + 0.1 * breath);
    rgb += mix(vec3(1.0, 0.62, 0.34), vec3(1.0, 0.24, 0.1), smoothstep(0.0, 50.0, below)) * plume;
    alpha += plume;
  }

  /* Les carreaux. */
  for (int part = 3; part >= 1; part--) {
    float on = part == 1 ? lit.x : part == 2 ? lit.y : lit.z;
    float d = shape(p, part);
    float inside = smoothstep(smooth_, -smooth_, d);
    float beat = 0.88 + 0.12 * sin(time * 2.6 - float(part) * 1.1);
    float glow = exp(-max(d, 0.0) * 0.34) * on * 0.62 * beat * (1.0 - inside);
    rgb = rgb + vec3(1.0, 0.4, 0.17) * glow;
    alpha = min(1.0, alpha + glow);
    float line = smoothstep(0.75 + smooth_, 0.75 - smooth_, abs(d + 0.75)) * inside;
    float glass = inside * mix(0.07, 0.05, day) + line * mix(0.42, 0.5, day);
    vec3 off = mix(vec3(0.72, 0.82, 0.94), vec3(0.32, 0.38, 0.46), day);
    vec3 stone = facet(p, part, d, flux(0.7 + 0.1 * float(part) + 0.08 * (beat - 0.9)), 0.72);
    vec3 face = mix(off * glass, stone * inside, on);
    float cover = mix(glass, inside, on);
    rgb = face + rgb * (1.0 - cover);
    alpha = cover + alpha * (1.0 - cover);
  }

  /* Le pique : froid à la pointe, la chaleur monte avec la journée. */
  float d = spade(p);
  float inside = smoothstep(smooth_, -smooth_, d);
  if (inside > 0.0) {
    float height = clamp((p.y - 3.0) / 41.0, 0.0, 1.0);
    float wave = (noise(vec2(p.x * 0.09, p.y * 0.09 + time * 0.22)) - 0.5) * 0.22;
    float t = height * (0.5 + 0.46 * heat) + wave * height + heat * 0.05;
    float molten = smoothstep(0.62, 1.0, t) * heat;
    rgb = mix(rgb, facet(p, 0, d, flux(t), 0.18 + 0.4 * molten), inside);
    alpha = mix(alpha, 1.0, inside);
  }
  color = vec4(min(rgb, vec3(alpha)), alpha);
}
