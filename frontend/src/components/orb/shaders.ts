/**
 * GLSL for the Siri orb (the iOS 27 look).
 *
 * One full-canvas quad, shaded analytically and written as premultiplied alpha,
 * so the canvas stays transparent over any page.
 *
 * The sphere is black glass above and clear glass below, like a drop hanging
 * off the Dynamic Island. Light lies along its equator. In silence it is one
 * white-hot sliver, warm on one side and blue on the other, rocking slowly.
 * A voice opens it into ribbons that cross and twist. Every ribbon is drawn
 * once per wavelength with a slightly different phase, as a prism would do it,
 * so the rainbow appears where the ribbons slope and overlap and the middle
 * stays white.
 *
 * Thinking gathers the light into a single drop, which breaks into a ring of
 * circling dots.
 */

export const vertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

export const fragmentShader = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform float uLevel;    // how far the voice opens the ribbons, 0..1
uniform float uEnergy;   // extra brightness while speaking, 0..1
uniform vec4 uBands;     // smoothed low / low-mid / high-mid / high bands, 0..1
uniform float uDark;     // 0 = light page, 1 = dark page (animated between)
uniform float uGlow;     // light thrown outside the glass
uniform float uPx;       // one device pixel in canvas space ([-1, 1] spans the canvas)
uniform float uRadius;   // sphere radius in canvas space
uniform float uThinking; // 0..1: ribbons, then a drop, then circling dots
uniform float uSpin;     // angle of the ring of dots (radians)
uniform float uIntro;    // 0..1 entrance

const float PI = 3.14159265;
const float HORIZON = -0.03;  // where the light lies, just below the middle
const int WAVES = 11;         // wavelengths sampled across the spectrum

float gauss(float x, float w) {
  float d = x / w;
  return exp(-d * d);
}

// Premultiplied "over": paints colour c at opacity a on top of dst.
vec4 over(vec4 dst, vec3 c, float a) {
  return vec4(c * a + dst.rgb * (1.0 - a), a + dst.a * (1.0 - a));
}

// The sheet of light between two curves. It carries a fixed amount of light, so it
// burns white where the curves pinch together and turns to clear silk where they part.
// Across its width it turns from bright to clear, at a slightly different place for each
// wavelength (l), which leaves pale yellow and cyan inside the silk.
float ribbon(float y, float a, float b, float soft, float l, float phase) {
  float lo = min(a, b);
  float hi = max(a, b);
  float body = smoothstep(lo - soft, lo + soft, y) * (1.0 - smoothstep(hi - soft, hi + soft, y));
  float pos = clamp((y - lo) / max(hi - lo, 0.001), 0.0, 1.0);
  float wide = smoothstep(0.05, 0.22, hi - lo);
  float silk = 0.5 + 0.5 * cos(PI * (1.15 * pos + 0.30 * l) + phase);
  return body * mix(1.0, 0.16 + 1.5 * silk * silk, wide) / (hi - lo + 0.07);
}

// The light along the equator, as linear RGB.
vec3 lightField(vec2 q, float t, float pxq) {
  float y = q.y - HORIZON;
  float u = q.x / 0.95;
  float open = 1.0 - smoothstep(0.0, 0.55, uThinking);   // 1 = spread out, 0 = gathered in
  float reach = mix(0.16, 1.0, open);
  float s = u / reach;
  float span = clamp(1.0 - s * s, 0.0, 1.0);
  float env = span * span;

  float amp = mix(0.05, 0.27, uLevel) * mix(0.9, 1.0, open);
  float aA = amp * (0.92 + 0.35 * uBands.x);
  float aB = amp * (0.74 + 0.40 * uBands.y);
  float aC = amp * (0.62 + 0.45 * uBands.z);
  float bend = 0.18 + 0.24 * uLevel;                      // how strongly the glass splits colour
  float tilt = sin(0.55 * t + 0.9 * u);                   // which side is warm, which is blue
  float fringe = (0.013 + 0.012 * uLevel) * tilt * env;
  float soft = 0.009 + 0.006 * uLevel + pxq;

  vec3 sum = vec3(0.0);
  vec3 weight = vec3(0.0);
  if (abs(y) < amp * 1.6 + 0.12) {
    for (int i = 0; i < WAVES; i++) {
      float l = float(i) / float(WAVES - 1) * 2.0 - 1.0;  // -1 red .. 1 violet
      vec3 w = exp(-pow((vec3(l) - vec3(-0.62, 0.0, 0.62)) / 0.42, vec3(2.0)));
      float yl = y + fringe * l;
      float a = aA * env * sin(2.3 * u + 1.25 * t + bend * l);
      float b = aB * env * sin(3.0 * u - 0.95 * t + 1.9 - bend * 0.8 * l);
      float c = aC * env * sin(1.7 * u + 0.70 * t + 4.1 + bend * 1.2 * l);
      float light = ribbon(yl, a, b, soft, l, 0.8 * t) + 0.8 * ribbon(yl, b, c, soft, l, 2.4 - 0.6 * t);
      sum += w * light;
      weight += w;
    }
    sum /= weight;
  }

  float heart = s - 0.16 * sin(0.6 * t);                  // the hottest point wanders
  float hot = exp(-heart * heart / 0.13);
  vec3 L = sum * env * (0.045 + 0.24 * hot) * (1.0 + 0.45 * uEnergy);

  // A hairline runs on from the light to the rim on both sides.
  L += vec3(0.80, 0.86, 1.0) * gauss(y, 0.009 + pxq) * clamp(1.0 - u * u, 0.0, 1.0) * 0.13 * open * (1.0 - 0.8 * uLevel);

  // Bloom: the light hazes the black glass above it and the clear glass below.
  float lift = 0.35 * amp * env * sin(2.3 * u + 1.25 * t);
  float d = abs(y - lift);
  vec3 warm = vec3(1.0, 0.86, 0.70);
  vec3 cool = vec3(0.70, 0.85, 1.0);
  vec3 tint = mix(cool, warm, 0.5 + 0.5 * tilt * sign(lift - y) * smoothstep(0.0, 0.06, d));
  float bright = 0.8 + 0.6 * uLevel + 0.8 * uEnergy;
  L += tint * hot * (exp(-d / 0.045) * 0.55 + exp(-d / 0.16) * 0.26) * bright;
  L += tint * exp(-s * s / 0.4) * exp(-d / 0.30) * 0.05 * bright;
  return L;
}

// Thinking: the drop of light, then the ring of dots it breaks into.
float dots(vec2 q, float pxq) {
  float form = smoothstep(0.35, 1.0, uThinking);
  float drop = 1.0 - smoothstep(0.45, 0.8, uThinking);
  vec2 c = q - vec2(0.0, HORIZON * (1.0 - form));
  float near = length(c * vec2(0.72, 1.0));
  float gather = smoothstep(0.15, 0.5, uThinking) * drop;
  float light = (1.0 - smoothstep(0.105 - pxq, 0.125 + pxq, near)) * gather * 1.6 + exp(-near / 0.11) * gather * 0.8;
  if (form > 0.0) {
    float ring = 0.33 * form;
    float blob = 0.0;
    for (int i = 0; i < 6; i++) {
      float ang = uSpin * 0.35 - float(i) * PI / 3.0;
      // A swell runs round the ring ahead of the dots, so each one grows and shrinks in turn.
      float size = mix(0.045, 0.098, 0.5 + 0.5 * cos(ang - uSpin)) * form;
      float dist = length(c - ring * vec2(cos(ang), sin(ang)));
      // Neighbours pull together like drops of water (a smooth union of circles).
      blob += exp(-(dist - size) * 26.0);
      light += exp(-max(dist - size, 0.0) / 0.05) * 0.10 * form;
    }
    float edge = -log(blob) / 26.0;
    light += (1.0 - smoothstep(-pxq, pxq + 0.008, edge)) * 2.4 * form;
  }
  return light;
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  vec2 q = p / uRadius;
  float pxq = uPx / uRadius;  // one device pixel, in sphere radii
  float r = length(q);
  float inside = 1.0 - smoothstep(1.0 - 1.25 * pxq, 1.0 + 0.25 * pxq, r);
  float z = sqrt(max(1.0 - r * r, 0.0));

  // The curve of the glass magnifies the light in the middle and draws it out at the edge.
  vec2 lq = q * mix(1.0, 0.9, z);
  float wake = smoothstep(0.15, 1.0, uIntro);
  lq.x /= mix(0.25, 1.0, 1.0 - pow(1.0 - wake, 3.0));

  vec3 light = lightField(lq, uTime, pxq) * (1.0 - smoothstep(0.3, 0.62, uThinking)) * wake;
  light += vec3(dots(q, pxq)) * vec3(1.0, 0.99, 0.97);
  light *= inside;

  // --- Glass ---------------------------------------------------------------
  vec4 C = vec4(0.0);

  // The shadow it casts on a light page.
  float sd = length(vec2(q.x, (q.y + 0.13) * 1.05));
  C = over(C, vec3(0.04, 0.05, 0.10), mix(0.17, 0.0, uDark) * pow(1.0 - smoothstep(0.80, 1.34, sd), 1.5) * (1.0 - inside));

  // Black above, clearing below the light. While thinking the whole drop goes dark.
  float clearing = smoothstep(-0.72, -0.02, q.y);
  clearing *= clearing * (2.0 - clearing);
  float clearGlass = mix(0.07, 0.05, uDark) + 0.20 * smoothstep(0.80, 1.0, r) * (1.0 - uDark);
  float body = mix(clearGlass, 1.0, clearing);
  body = mix(body, 1.0, 0.86 * uThinking);
  C = over(C, vec3(0.004, 0.005, 0.008), body * inside);

  // --- Light on and in the glass ---------------------------------------------
  float side = exp(-pow((q.y - HORIZON) / 0.30, 2.0));   // the rim beside the light
  float under = smoothstep(-0.25, -1.0, q.y);
  float over_ = smoothstep(0.2, 1.0, q.y);
  float r0 = 1.0 - 1.6 * pxq - 0.004;
  float wRim = 1.15 * pxq + 0.004;
  float split = (0.55 * pxq + 0.002) * side * (q.x < 0.0 ? -1.0 : 1.0);
  vec3 rim = vec3(gauss(r - r0 + split, wRim), gauss(r - r0, wRim), gauss(r - r0 - split, wRim));
  float lit = 0.75 + 0.5 * uLevel + 0.5 * uEnergy;
  vec3 E = rim * (0.13 + 0.10 * over_ + 0.50 * side * lit + 0.62 * under);
  // The light bends round the edge of the glass just inside the rim.
  E += vec3(0.74, 0.83, 1.0) * gauss(r - 0.955, 0.045) * (side * 0.20 * lit + under * 0.16);
  // Light falling through into the clear half, and gathering at the bottom.
  E += vec3(0.60, 0.68, 0.90) * smoothstep(0.0, -0.9, q.y) * (0.035 + 0.05 * r * r) * uDark;
  E += vec3(0.78, 0.84, 1.0) * gauss(length(q - vec2(0.0, -1.02)), 0.36) * (0.10 + 0.14 * uLevel) * mix(0.5, 1.0, uDark);
  // A breath of sky on the top of the drop, so it is a solid on a black page.
  E += vec3(0.62, 0.70, 0.88) * smoothstep(0.55, 1.02, r) * smoothstep(0.1, 0.95, q.y) * 0.075;
  E *= inside * (1.0 - 0.45 * uThinking);

  vec3 L = 1.0 - exp(-(light * 1.75));                   // overlaps burn to white
  L = 1.0 - (1.0 - L) * (1.0 - min(E, vec3(1.0)));

  // Light spilling onto a dark page.
  float halo = exp(-max(r - 1.0, 0.0) * 8.0) * (1.0 - inside);
  float spill = halo * uGlow * uDark * (0.02 + 0.10 * uLevel + 0.10 * uEnergy) * (0.4 + 0.6 * side);
  L += vec3(0.72, 0.82, 1.0) * spill;

  // Light covers what is behind it, so its colours hold on a white page too.
  float a = clamp(max(L.r, max(L.g, L.b)), 0.0, 1.0);
  vec4 col = vec4(L + C.rgb * (1.0 - a), a + C.a * (1.0 - a));
  col *= smoothstep(0.0, 0.3, uIntro);
  gl_FragColor = vec4(min(col.rgb, vec3(1.0)), clamp(col.a, 0.0, 1.0));
}
`
