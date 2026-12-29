import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as Phosphor from '@phosphor-icons/react'

const RENDER = 1024
const OUT = 224

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
renderer.setSize(RENDER, RENDER)
renderer.setClearColor(0, 0)
renderer.toneMapping = THREE.NeutralToneMapping
renderer.toneMappingExposure = 1.02
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap

const environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture

/* ---------- Materials and shapes ---------- */

const paint = (color, extra = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.22, ...extra })
const gold = () => new THREE.MeshPhysicalMaterial({ color: '#ffb41f', roughness: 0.26, metalness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 })
const WHITE = '#ffffff'

function mesh(geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geometry, typeof material === 'string' ? paint(material) : material)
  m.position.set(x, y, z)
  m.rotation.set(rx, ry, rz)
  m.castShadow = m.receiveShadow = true
  return m
}
const group = (...parts) => new THREE.Group().add(...parts)
const box = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 8, Math.min(r, w / 2, h / 2, d / 2) - 0.0001)
const pill = (r, length) => new THREE.CapsuleGeometry(r, length, 16, 40)
const ball = (r) => new THREE.SphereGeometry(r, 48, 32)
const disc = (r, h, soft = 0.05) => {
  const p = [new THREE.Vector2(0, -h / 2)]
  for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2); p.push(new THREE.Vector2(r - soft + Math.cos(a) * soft, -h / 2 + soft + Math.sin(a) * soft)) }
  for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); p.push(new THREE.Vector2(r - soft + Math.cos(a) * soft, h / 2 - soft + Math.sin(a) * soft)) }
  p.push(new THREE.Vector2(0, h / 2))
  return new THREE.LatheGeometry(p, 72)
}
const tube = (points, r, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed), 80, r, 20, closed)
/** A tube with round ends. */
const cord = (points, r, material) => {
  const mat = typeof material === 'string' ? paint(material) : material
  return group(mesh(tube(points, r), mat), mesh(ball(r), mat, ...points[0]), mesh(ball(r), mat, ...points.at(-1)))
}
const arc = (radius, r, from, to, material) => {
  const points = Array.from({ length: 25 }, (_, i) => { const a = from + ((to - from) * i) / 24; return [Math.cos(a) * radius, Math.sin(a) * radius, 0] })
  return cord(points, r, material)
}
const puff = (shape, depth, bevel, curveSegments = 32) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 12, curveSegments })
  g.translate(0, 0, -depth / 2)
  return g
}
/** A shape blown up like a balloon: thickest far from its edge, thin at its tips. The outline must be visible from (cx, cy). */
function inflate(shape, height, cx = 0, cy = 0) {
  const edge = shape.getSpacedPoints(360).slice(0, -1).map((p) => [p.x, p.y])
  const n = edge.length, rings = 44
  const gap = (x, y) => {
    let best = Infinity
    for (let i = 0; i < n; i++) {
      const [ax, ay] = edge[i], [bx, by] = edge[(i + 1) % n]
      const ux = bx - ax, uy = by - ay
      const t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1)))
      best = Math.min(best, Math.hypot(x - ax - ux * t, y - ay - uy * t))
    }
    return best
  }
  const points = []
  let deepest = 0
  for (let r = 0; r < rings; r++) {
    const t = Math.sin(((r / rings) * Math.PI) / 2)
    for (const [x, y] of edge) { const px = cx + (x - cx) * t, py = cy + (y - cy) * t, d = gap(px, py); deepest = Math.max(deepest, d); points.push([px, py, d]) }
  }
  const position = [], index = []
  for (const side of [1, -1]) for (const [x, y, d] of points) { const k = 1 - d / deepest; position.push(x, y, side * height * Math.sqrt(Math.max(0, 1 - k * k))) }
  const front = points.length, rim = position.length / 3
  for (const [x, y] of edge) position.push(x, y, 0)
  const at = (side, r, i) => (r === rings ? rim + (i % n) : side * front + r * n + (i % n))
  for (const side of [0, 1]) for (let r = 0; r < rings; r++) for (let i = 0; i < n; i++) {
    const a = at(side, r, i), b = at(side, r, i + 1), c = at(side, r + 1, i), d = at(side, r + 1, i + 1)
    index.push(...(side ? [a, b, c, b, d, c] : [a, c, b, b, c, d]))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}
/** Colours a shape from one end to the other. */
function shade(geometry, stops, axis = new THREE.Vector3(0, 1, 0)) {
  geometry.computeBoundingBox()
  const pos = geometry.attributes.position
  const v = new THREE.Vector3()
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < pos.count; i++) { const d = v.fromBufferAttribute(pos, i).dot(axis); lo = Math.min(lo, d); hi = Math.max(hi, d) }
  const colors = stops.map((s) => new THREE.Color(s))
  const out = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const t = ((v.fromBufferAttribute(pos, i).dot(axis) - lo) / (hi - lo)) * (stops.length - 1)
    const k = Math.min(stops.length - 2, Math.floor(t))
    c.lerpColors(colors[k], colors[k + 1], t - k).toArray(out, i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(out, 3))
  return geometry
}
const blend = (extra) => paint(WHITE, { vertexColors: true, ...extra })

function bubble(w, h, r, tail = -1) {
  const s = new THREE.Shape()
  const x = w / 2, y = h / 2
  s.moveTo(-x + r, y)
  s.lineTo(x - r, y); s.quadraticCurveTo(x, y, x, y - r)
  s.lineTo(x, -y + r); s.quadraticCurveTo(x, -y, x - r, -y)
  if (tail > 0) { s.lineTo(x - 0.28, -y); s.quadraticCurveTo(x - 0.16, -y - 0.42, x - 0.62, -y - 0.02) }
  if (tail < 0) { s.lineTo(-x + 0.72, -y); s.quadraticCurveTo(-x + 0.2, -y - 0.42, -x + 0.3, -y + 0.02) }
  s.lineTo(-x + r, -y); s.quadraticCurveTo(-x, -y, -x, -y + r)
  s.lineTo(-x, y - r); s.quadraticCurveTo(-x, y, -x + r, y)
  return s
}
function star4(r, waist = 0.17) {
  const s = new THREE.Shape().moveTo(0, r)
  for (const [x, y, wx, wy] of [[1, 0, 1, 1], [0, -1, 1, -1], [-1, 0, -1, -1], [0, 1, -1, 1]]) s.quadraticCurveTo(wx * waist * r, wy * waist * r, x * r, y * r)
  return s
}
/** A Phosphor glyph as a raised shape, one unit across. */
function glyph(Icon, depth, bevel, weight = 'fill') {
  const svg = renderToStaticMarkup(createElement(Icon, { weight }))
  const shapes = new SVGLoader().parse(svg).paths.flatMap((p) => SVGLoader.createShapes(p))
  const geometries = shapes.map((s) => new THREE.ExtrudeGeometry(s, { depth: depth * 256, bevelEnabled: true, bevelThickness: bevel * 256, bevelSize: bevel * 256, bevelOffset: -bevel * 256, bevelSegments: 8, curveSegments: 24 }))
  return geometries.map((g) => { g.translate(-128, -128, 0); g.rotateX(Math.PI); g.scale(1 / 256, 1 / 256, 1 / 256); g.translate(0, 0, depth); return g })
}
const glyphMesh = (Icon, size, depth, bevel, material, z = 0, weight) => {
  const g = group(...glyph(Icon, depth, bevel, weight).map((x) => mesh(x, material)))
  g.scale.setScalar(size); g.position.z = z
  return g
}
const FACE = Math.PI / 2 // turns a disc to face the camera

function flame(scale = 1) {
  const s = new THREE.Shape()
  s.moveTo(0.06 * scale, 1.2 * scale)
  s.bezierCurveTo(0.2 * scale, 0.72 * scale, 0.86 * scale, 0.42 * scale, 0.86 * scale, -0.24 * scale)
  s.bezierCurveTo(0.86 * scale, -0.82 * scale, 0.46 * scale, -1.12 * scale, 0, -1.12 * scale)
  s.bezierCurveTo(-0.46 * scale, -1.12 * scale, -0.86 * scale, -0.82 * scale, -0.86 * scale, -0.26 * scale)
  s.bezierCurveTo(-0.86 * scale, 0.08 * scale, -0.7 * scale, 0.34 * scale, -0.5 * scale, 0.54 * scale)
  s.bezierCurveTo(-0.44 * scale, 0.34 * scale, -0.36 * scale, 0.24 * scale, -0.22 * scale, 0.2 * scale)
  s.bezierCurveTo(-0.3 * scale, 0.62 * scale, -0.16 * scale, 0.98 * scale, 0.06 * scale, 1.2 * scale)
  return s
}
const coin = (parts, material, rim) => group(
  mesh(disc(1, 0.24, 0.08), material, 0, 0, 0, FACE),
  mesh(new THREE.TorusGeometry(0.88, 0.09, 24, 96), rim, 0, 0, 0.11),
  ...parts,
)

/* ---------- The icons ---------- */

const ICONS = {
  mic: { turn: [0.1, -0.42, -0.2], make: () => {
    const head = '#2f8bff'
    return group(
      mesh(pill(0.44, 0.56), head, 0, 0.5, 0),
      ...[0.98, 0.8, 0.62].map((y) => mesh(new THREE.TorusGeometry(y > 0.9 ? 0.4 : 0.445, 0.028, 16, 64), '#0a4fd0', 0, y - 0.02, 0, FACE)),
      mesh(new THREE.TorusGeometry(0.45, 0.07, 20, 72), WHITE, 0, 0.36, 0, FACE),
      arc(0.74, 0.085, Math.PI, Math.PI * 2, '#b4c5e4').translateY(0.28),
      mesh(pill(0.085, 0.3), '#b4c5e4', 0, -0.62, 0),
      mesh(disc(0.5, 0.17, 0.08), head, 0, -0.9, 0),
    )
  } },
  briefcase: { turn: [0.28, -0.5, 0], make: () => briefcase('#6a67f0', '#4a46c8') },
  'briefcase-blue': { turn: [0.28, -0.5, 0], make: () => briefcase('#2f8bff', '#0a5fdc') },
  chat: { turn: [0.08, -0.42, 0], make: () => group(
    mesh(puff(bubble(2.1, 1.6, 0.62), 0.34, 0.2), '#30c768'),
    ...[-0.52, 0, 0.52].map((x) => mesh(ball(0.17), WHITE, x, 0, 0.36)),
  ) },
  chats: { turn: [0.08, -0.4, 0], make: () => group(
    mesh(puff(bubble(1.7, 1.25, 0.5, 1), 0.24, 0.16), '#ffe2ae', 0.42, 0.42, -0.34),
    mesh(puff(bubble(1.7, 1.25, 0.5), 0.28, 0.18), '#ff9a1a', -0.32, -0.32, 0.22),
    ...[-0.4, 0, 0.4].map((x) => mesh(ball(0.125), WHITE, x - 0.32, -0.32, 0.54)),
  ) },
  map: { turn: [0.3, -0.36, 0], make: () => {
    const fold = 0.42, w = 0.78, step = w * Math.cos(fold) * 0.985
    const red = paint('#ff3b30')
    const profile = [[0, -0.62], [0.05, -0.56], [0.17, -0.3], [0.32, -0.06], [0.38, 0.14], [0.34, 0.34], [0.2, 0.48], [0, 0.53]].map((p) => new THREE.Vector2(...p))
    const pin = group(mesh(new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(40), 48), red), mesh(ball(0.16), WHITE, 0, 0.15, 0.29))
    pin.position.set(0.3, 0.42, 0.42)
    return group(
      mesh(box(w, 1.5, 0.12, 0.05), '#ff9f1f', -step, 0, 0, 0, fold),
      mesh(box(w, 1.5, 0.12, 0.05), '#ffe7bd', 0, 0, 0, 0, -fold),
      mesh(box(w, 1.5, 0.12, 0.05), '#ff9f1f', step, 0, 0, 0, fold),
      pin,
    )
  } },
  sparkle: { turn: [0.06, -0.34, 0], make: () => {
    const run = new THREE.Vector3(0.7, -0.7, 0)
    const tone = ['#2ba3ff', '#8b62ff', '#ff3f8e', '#ff9a3d']
    const g = (r) => shade(inflate(star4(r), r * 0.3), tone, run)
    return group(
      mesh(g(1.25), blend(), -0.12, -0.1, 0),
      mesh(g(0.5), blend(), 0.88, 0.8, 0.12),
      mesh(g(0.4), blend(), 0.92, -0.86, 0.1),
    )
  } },
  target: { turn: [0.12, -0.5, 0], make: () => {
    const dart = group(
      mesh(pill(0.055, 0.95), '#3c4456', 0, 0, 0.62, FACE),
      ...[0, 1, 2].map((i) => mesh(box(0.3, 0.05, 0.42, 0.024), '#2f8bff', Math.cos((i * 2 * Math.PI) / 3) * 0.15, Math.sin((i * 2 * Math.PI) / 3) * 0.15, 1.12, 0, 0, (i * 2 * Math.PI) / 3)),
    )
    dart.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.86, 0.62, 0.66).normalize())
    dart.position.z = 0.26
    return group(
      mesh(disc(1.08, 0.24, 0.1), '#ff3b30', 0, 0, 0, FACE),
      mesh(disc(0.8, 0.28, 0.05), WHITE, 0, 0, 0.03, FACE),
      mesh(disc(0.53, 0.32, 0.05), '#ff3b30', 0, 0, 0.06, FACE),
      mesh(disc(0.25, 0.36, 0.05), WHITE, 0, 0, 0.09, FACE),
      dart,
    )
  } },
  wave: { turn: [0.06, -0.46, 0], make: () => group(...[0.34, 0.98, 1.6, 0.78, 1.2, 0.4].map((h, i) => mesh(shade(pill(0.145, h), ['#0fa398', '#45e0cf']), blend(), (i - 2.5) * 0.39, 0, 0))) },
  chart: { turn: [0.2, -0.5, 0], make: () => {
    const tip = mesh(new THREE.ConeGeometry(0.2, 0.34, 40), gold(), 0.97, 1.13, 0.1, 0, 0, -0.86)
    return group(
      ...[[0.7, '#d58cf5'], [1.1, '#bd66ea'], [1.55, '#a546d8']].map(([h, c], i) => mesh(box(0.5, h, 0.5, 0.13), c, (i - 1) * 0.66, h / 2 - 0.98, 0)),
      cord([[-0.95, 0.08, 0.1], [-0.4, 0.42, 0.1], [0.1, 0.5, 0.1], [0.86, 1.02, 0.1]], 0.08, gold()), tip,
    )
  } },
  idcard: { turn: [0.12, -0.46, 0.05], make: () => {
    const bust = new THREE.Shape().moveTo(-0.32, 0).bezierCurveTo(-0.32, 0.34, 0.32, 0.34, 0.32, 0).lineTo(-0.32, 0)
    return group(
      mesh(box(2.1, 1.42, 0.22, 0.1), '#2fbd66'),
      mesh(box(0.86, 0.94, 0.08, 0.04), '#d9f7e4', -0.48, -0.06, 0.12),
      mesh(ball(0.18), '#1f9c50', -0.48, 0.12, 0.17), mesh(puff(bust, 0.08, 0.04), '#1f9c50', -0.48, -0.42, 0.18),
      ...[[0.24, 0.62], [-0.04, 0.62], [-0.32, 0.4]].map(([y, w]) => mesh(pill(0.055, w - 0.11), WHITE, 0.24 + w / 2, y, 0.12, 0, 0, FACE)),
      mesh(box(0.42, 0.3, 0.3, 0.09), '#e8edf5', 0, 0.76, 0),
    )
  } },
  toolbox: { turn: [0.32, -0.52, 0], make: () => group(
    mesh(box(2.1, 0.86, 1, 0.14), '#8556ff', 0, -0.38, 0),
    mesh(box(2.16, 0.46, 1.06, 0.16), '#a883ff', 0, 0.24, 0),
    cord([[-0.46, 0.44, 0], [-0.44, 0.78, 0], [-0.28, 0.9, 0], [0.28, 0.9, 0], [0.44, 0.78, 0], [0.46, 0.44, 0]], 0.09, '#4d2bb8'),
    ...[-0.6, 0.6].map((x) => mesh(box(0.28, 0.44, 0.14, 0.05), gold(), x, 0.02, 0.53)),
  ) },
  fire: { turn: [0.04, -0.36, 0], make: () => group(
    mesh(shade(inflate(flame(), 0.42, 0, -0.35), ['#ff3114', '#ff5a14', '#ffa31a']), blend({ roughness: 0.3 })),
    mesh(shade(inflate(flame(0.54), 0.26, 0, -0.19), ['#ffb800', '#ffe64d']), blend({ roughness: 0.3 }), 0.03, -0.44, 0.3),
  ) },
  phone: { turn: [0.1, -0.4, 0], make: () => {
    const teal = paint('#17b8a8')
    const handset = group(
      mesh(tube([[0, 0.78, 0.06], [-0.34, 0.5, 0], [-0.44, 0, 0], [-0.34, -0.5, 0], [0, -0.78, 0.06]], 0.24), teal),
      mesh(box(0.66, 0.5, 0.56, 0.2), teal, 0.04, 0.82, 0.04, 0, 0, -0.22),
      mesh(box(0.66, 0.5, 0.56, 0.2), teal, 0.04, -0.82, 0.04, 0, 0, 0.22),
    )
    handset.rotation.z = 0.72
    return group(handset, arc(0.42, 0.075, -0.1, 1.67, '#b9f5ec').translateX(0.22).translateY(0.12), arc(0.78, 0.075, -0.1, 1.67, '#7fe8da').translateX(0.22).translateY(0.12))
  } },
  cap: { turn: [0.5, 0, 0], make: () => {
    const board = mesh(box(1.7, 0.13, 1.7, 0.06), '#6a67f0', 0, 0.3, 0, 0, Math.PI / 4 + 0.24)
    return group(
      board,
      mesh(disc(0.74, 0.72, 0.1), '#4a46c8', 0, -0.1, 0),
      mesh(disc(0.12, 0.1, 0.045), gold(), 0, 0.4, 0),
      cord([[0, 0.42, 0], [0.5, 0.41, 0.34], [0.86, 0.36, 0.56], [0.92, 0.1, 0.6], [0.92, -0.3, 0.6]], 0.045, gold()),
      mesh(pill(0.11, 0.24), gold(), 0.92, -0.42, 0.6),
    )
  } },
  plane: { turn: [0.62, -0.62, 0.42], make: () => {
    const wing = (span, root, tip, sweep) => new THREE.Shape().moveTo(0, root / 2).lineTo(span, tip / 2 - sweep).lineTo(span, -tip / 2 - sweep).lineTo(0, -root / 2).lineTo(-span, -tip / 2 - sweep).lineTo(-span, tip / 2 - sweep).lineTo(0, root / 2)
    const g = group(
      mesh(pill(0.25, 1.62), '#f6f9ff', 0, 0, 0),
      mesh(puff(wing(1.22, 0.62, 0.3, 0.46), 0.03, 0.045), '#2a9df4', 0, 0.12, -0.04),
      mesh(puff(wing(0.52, 0.36, 0.2, 0.2), 0.02, 0.035), '#2a9df4', 0, -0.82, 0.05),
      mesh(puff(new THREE.Shape().moveTo(-0.72, 0.1).lineTo(-1.02, 0.62).lineTo(-0.78, 0.62).lineTo(-0.34, 0.1).lineTo(-0.72, 0.1), 0.04, 0.035), '#1677d2', 0, 0, 0, FACE, FACE, 0),
      ...[-0.52, 0.52].map((x) => mesh(pill(0.105, 0.24), '#d6e4f5', x, 0.06, -0.2)),
      mesh(box(0.34, 0.2, 0.12, 0.055), '#2b4f86', 0, 0.84, 0.165, -0.28),
    )
    return g
  } },
  clipboard: { turn: [0.12, -0.44, 0], make: () => group(
    mesh(box(1.6, 2, 0.2, 0.09), '#2f8bff'),
    mesh(box(1.28, 1.6, 0.08, 0.035), WHITE, 0, -0.08, 0.12),
    mesh(box(0.74, 0.32, 0.28, 0.1), '#d3dcea', 0, 0.94, 0.08),
    ...[0.36, -0.08, -0.52].flatMap((y) => [mesh(ball(0.095), '#30c768', -0.4, y, 0.17), mesh(pill(0.05, 0.5), '#a9b8cf', 0.12, y, 0.16, 0, 0, FACE)]),
  ) },
  lock: { turn: [0.14, -0.46, 0], make: () => padlock('#2f8bff', '#dfe8f7', '#0a3f9e') },
  user: { turn: [0.08, -0.38, 0], make: () => {
    const profile = [[0, 0.52], [0.36, 0.46], [0.68, 0.22], [0.84, -0.16], [0.84, -0.32], [0.76, -0.42], [0, -0.44]].map((p) => new THREE.Vector2(...p))
    const body = mesh(new THREE.LatheGeometry(new THREE.SplineCurve(profile).getPoints(60).reverse(), 72), paint('#2f8bff', { side: THREE.DoubleSide }), 0, -0.62, 0)
    body.scale.z = 0.62
    return group(mesh(ball(0.5), '#5aa6ff', 0, 0.42, 0), body,
      mesh(box(0.68, 0.24, 0.24, 0.11), '#30c768', 0.86, 0.72, 0.3), mesh(box(0.24, 0.68, 0.24, 0.11), '#30c768', 0.86, 0.72, 0.3))
  } },
  ear: { turn: [0.06, -0.44, 0], make: () => glyphMesh(Phosphor.EarIcon, 2.2, 0.09, 0.022, paint('#b45cf0'), 0, 'fill') },
}
function briefcase(color, dark) {
  return group(
    mesh(box(2.2, 1.42, 0.72, 0.2), color, 0, -0.14, 0),
    cord([[-0.42, 0.5, 0], [-0.4, 0.82, 0], [-0.26, 0.92, 0], [0.26, 0.92, 0], [0.4, 0.82, 0], [0.42, 0.5, 0]], 0.09, dark),
    mesh(box(2.24, 0.1, 0.76, 0.04), dark, 0, -0.06, 0),
    mesh(box(0.4, 0.36, 0.16, 0.06), gold(), 0, -0.06, 0.36),
  )
}
function padlock(color, metal, hole) {
  return group(
    mesh(box(1.6, 1.3, 0.72, 0.26), color, 0, -0.42, 0),
    cord([[-0.46, 0.1, 0], [-0.46, 0.5, 0], [-0.32, 0.84, 0], [0, 0.98, 0], [0.32, 0.84, 0], [0.46, 0.5, 0], [0.46, 0.1, 0]], 0.13, metal),
    mesh(disc(0.17, 0.06, 0.02), hole, 0, -0.32, 0.345, FACE), mesh(box(0.15, 0.4, 0.06, 0.028), hole, 0, -0.5, 0.345),
  )
}
/** The badges on the journey page: a gold coin with the badge's symbol raised on it. */
const BADGE_GLYPHS = {
  microphone: 'MicrophoneIcon',
  rocket: 'RocketLaunchIcon',
  medal: 'MedalIcon',
  trophy: 'TrophyIcon',
  star: 'StarIcon',
  sparkle: 'SparkleIcon',
  fire: 'FireIcon',
  crown: 'CrownIcon',
  check: 'CheckCircleIcon',
  target: 'TargetIcon',
}
for (const [name, icon] of Object.entries(BADGE_GLYPHS)) {
  ICONS['badge-' + name] = { turn: [0.08, -0.4, 0], make: () => coin([glyphMesh(Phosphor[icon], 1.18, 0.07, 0.014, paint('#fff6dc'), 0.12)], gold(), gold()) }
}
ICONS['badge-locked'] = { turn: [0.08, -0.4, 0], make: () => coin([glyphMesh(Phosphor.LockSimpleIcon, 1.08, 0.07, 0.014, paint('#c9ced8'), 0.12)], paint('#7d8492'), paint('#8f96a4')) }

/* ---------- Drawing one ---------- */

function draw(name) {
  const { make, turn } = ICONS[name]
  const scene = new THREE.Scene()
  scene.environment = environment
  scene.environmentIntensity = 0.62
  const model = make()
  model.rotation.set(...turn)
  scene.add(model)
  const key = new THREE.DirectionalLight('#fffaf2', 2.5)
  key.position.set(-2.6, 4.4, 4.6)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 0.5, far: 14 })
  key.shadow.radius = 5
  key.shadow.bias = -0.0006
  key.shadow.normalBias = 0.02
  const rim = new THREE.DirectionalLight('#cfe0ff', 1.3)
  rim.position.set(4, 1.5, -3)
  scene.add(key, rim, new THREE.HemisphereLight('#ffffff', '#fff4ea', 0.75))
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 40)
  camera.position.z = 9.4
  renderer.render(scene, camera)

  // Trim to the drawn shape, so every icon fills its square the same way.
  const full = Object.assign(document.createElement('canvas'), { width: RENDER, height: RENDER })
  const fx = full.getContext('2d', { willReadFrequently: true })
  fx.drawImage(renderer.domElement, 0, 0)
  const px = fx.getImageData(0, 0, RENDER, RENDER).data
  let x0 = RENDER, y0 = RENDER, x1 = 0, y1 = 0
  for (let y = 0; y < RENDER; y++) for (let x = 0; x < RENDER; x++) if (px[(y * RENDER + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const w = x1 - x0 + 1, h = y1 - y0 + 1
  const k = (OUT * 0.97) / Math.max(w, h)
  const out = Object.assign(document.createElement('canvas'), { width: OUT, height: OUT })
  const ox = out.getContext('2d')
  ox.imageSmoothingQuality = 'high'
  ox.drawImage(full, x0, y0, w, h, (OUT - w * k) / 2, (OUT - h * k) / 2, w * k, h * k)
  return out.toDataURL('image/webp', 0.9)
}

window.icons = {}
for (const name of Object.keys(ICONS)) {
  const url = (window.icons[name] = draw(name))
  const a = Object.assign(document.createElement('a'), { href: url, download: name + '.webp' })
  a.append(Object.assign(new Image(), { src: url }), Object.assign(new Image(), { src: url }), document.createElement('br'), name)
  document.body.append(a)
}
window.done = true
