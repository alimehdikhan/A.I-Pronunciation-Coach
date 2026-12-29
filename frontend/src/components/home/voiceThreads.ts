/**
 * The voice behind the home page headline: a sheet of fine threads that tangles when speech is unclear and
 * flows as one when it is understood. One white thread is the sound being worked on; it strays from the
 * others until `clear` reaches 1.
 */

const LEAD = '0.35, 1.4'

export const vertexShader = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPoint; // x: along the thread, -1..1; y: which edge of the line, -1 or 1

uniform vec2 uSize;     // canvas, in device pixels
uniform float uPx;      // device pixels per CSS pixel
uniform float uTime;
uniform float uClear;   // 0: tangled, 1: one voice; sweeps from left to right
uniform float uLevel;   // 0..1: how loudly the demo is speaking
uniform float uIntro;   // 0..1: silence, then the voice
uniform float uSpan;    // how many waves fit across
uniform float uCount;   // plain threads; two more instances draw the white one and its light
uniform float uCenter;
uniform float uScale;
uniform float uQuiet;   // how far the threads dim behind the words on the left
uniform vec2 uPointer;  // clip space
uniform float uPluck;

out float vEdge;
flat out float vHalf;
flat out float vSoft;
out vec4 vColor;

float orderAt(float x) {
  return smoothstep(-0.7, 0.7, mix(-1.75, 1.75, uClear) - x);
}

float curve(float x, float u, float phase, float lead) {
  float t = uTime;
  float s = x * uSpan;
  float loud = 0.3 + 0.7 * (0.5 + 0.5 * sin(s * 1.7 - t * 0.5)) * (0.55 + 0.45 * sin(s * 3.1 + 1.3 - t * 0.35));
  loud *= 1.0 + 0.55 * uLevel;
  float together = u * (0.14 + 0.62 * loud) * cos(s * 1.15 - t * 0.28 + u * 0.35) + 0.36 * loud * sin(s * 2.6 - t * 0.7 + u * 0.9);
  float tangled = u * 0.5
    + 0.22 * sin(s * 2.7 + phase + t * 0.6)
    + (0.12 + 0.1 * uLevel) * sin(s * 6.1 + phase * 1.7 - t * 0.9)
    + 0.05 * sin(s * 13.0 + phase * 2.3 + t * 1.6);
  float y = mix(tangled, together, orderAt(x));
  y += lead * (1.0 - orderAt(x)) * 0.22 * sin(s * 5.0 - t * 1.4);
  y = uCenter + 0.12 * x + y * uScale * mix(0.04, 1.0, uIntro);

  // The pointer parts the threads like strings, and they hum as they settle.
  vec2 away = vec2(x, y) - uPointer;
  float near = exp(-away.x * away.x / 0.03 - away.y * away.y / 0.09);
  y += uPluck * near * (0.24 * away.y / (abs(away.y) + 0.08) + 0.012 * sin(t * 26.0 + u * 5.0));
  return y;
}

void main() {
  float id = float(gl_InstanceID);
  float lead = step(uCount, id);
  float light = lead * (1.0 - step(uCount + 1.0, id)); // the white thread's light goes under it
  float u = id / (uCount - 1.0) * 2.0 - 1.0;
  float phase = id * 2.39996;
  if (lead > 0.5) {
    vec2 at = vec2(${LEAD});
    u = at.x;
    phase = at.y;
  }

  float x = aPoint.x * 1.02;
  vec2 here = vec2(x, curve(x, u, phase, lead));
  vec2 next = vec2(x + 0.004, curve(x + 0.004, u, phase, lead));
  vec2 along = normalize((next - here) * uSize);
  vec2 normal = vec2(-along.y, along.x);

  float width = mix(1.15, mix(2.25, 26.0, light), lead) * uPx;
  vHalf = width * 0.5;
  vSoft = light;
  vEdge = aPoint.y * (vHalf + 1.0);
  gl_Position = vec4(here + normal * vEdge * 2.0 / uSize, 0.0, 1.0);

  // The sheet turns as it flows: edge-on it catches the light, face-on it goes deep blue.
  float s = x * uSpan;
  float turn = 0.5 + 0.5 * cos(s * 1.15 - uTime * 0.28 + u * 2.6 + 0.6);
  vec3 blue = mix(vec3(0.02, 0.17, 0.55), vec3(0.04, 0.52, 1.0), turn);
  vec3 color = mix(blue, vec3(0.42, 0.66, 1.0), pow(turn, 4.0) * 0.8);
  float alpha = (0.16 + 0.6 * turn) * mix(0.58, 1.15, orderAt(x)) * (1.0 + 0.35 * uLevel);
  alpha = mix(alpha, mix(0.95, 0.28, light), lead);
  color = mix(color, mix(vec3(1.0), vec3(0.25, 0.6, 1.0), light), lead);

  float quiet = mix(uQuiet, min(1.0, uQuiet * 1.28), lead); // the white thread fades out before it reaches the words
  alpha *= mix(1.0 - quiet, 1.0, smoothstep(-0.2, 0.22, x));
  alpha *= smoothstep(0.0, 0.5, uIntro * 1.5 - (0.5 - x * 0.5)); // arrives from the right
  vColor = vec4(color, alpha);
}
`

export const fragmentShader = /* glsl */ `#version 300 es
precision highp float;

in float vEdge;
flat in float vHalf;
flat in float vSoft;
in vec4 vColor;
out vec4 color;

void main() {
  float d = abs(vEdge);
  float line = clamp(vHalf + 0.5 - d, 0.0, 1.0);
  float f = d / vHalf;
  float glow = exp(-f * f * 4.0) * clamp(vHalf - d, 0.0, 1.0);
  float a = vColor.a * mix(line, glow, vSoft);
  // Partly additive: light gathers where threads cross, without burning out to white or cyan.
  color = vec4(vColor.rgb * a, a * 0.62);
}
`
