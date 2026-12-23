// Writes assets/models, assets/animations and assets/sounds: npm run assets. The city comes from the boxes the scene
// collides with, so run this after every change to src/sim/city.ts. "npm run assets -- models" skips the sounds.
import { BLOCK, buildCity, GATE_RADIUS, hash, PARCELS, SIZE } from '../src/sim/city'
import { norm, UP, V, v } from '../src/sim/vec'
import { buildAudio } from './audio'
import { linear, Model, Paint } from './model'
import { buildClips } from './poses'
import { streets, windows } from './textures'

const { towers, gates, start, bridges, boxes } = buildCity()
const PINK = '#ff2d95', CYAN = '#00e5ff', VIOLET = '#a24dff', ORANGE = '#ff8a1f'
const lit = (color: string, glow = 0.2): Paint => ({ color, glow, rough: 0.6 })
/** Yellow glares where violet hardly shows. */
const evenGlow = (hue: string, glow: number) => {
  const [r, g, b] = linear(hue)
  return glow * Math.min(1.5, Math.max(0.6, 0.3 / (0.21 * r + 0.72 * g + 0.07 * b)))
}
const images = {
  streets: streets(), w0: windows(1, [0.1, 0.85, 1], [1, 0.2, 0.6]), w1: windows(2, [1, 0.25, 0.75], [0.6, 0.3, 1]), w2: windows(3, [0.55, 0.35, 1], [0.1, 0.9, 1])
}
const city = new Model()
city.quad({ color: '#05060f', glow: 0.17, glowColor: '#ffffff', glowImage: 'streets', rough: 0.25 },
  [v(0, 0.15, 0), v(SIZE, 0.15, 0), v(SIZE, 0.15, SIZE), v(0, 0.15, SIZE)], UP, [[0, 0], [PARCELS.x, 0], [PARCELS.x, PARCELS.z], [0, PARCELS.z]])
const dark: Paint = { color: '#0a0d1c', rough: 0.7 }
/** A lit edge round the top of a box: roofs have to be easy to see from above. */
const rim = (x: number, y: number, z: number, w: number, d: number, paint: Paint, r = 0.14) => {
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    city.box(paint, paint, v(x + (dx * w) / 2, y - r, z + (dz * d) / 2), dx ? v(r * 2, r * 2, d + r * 2) : v(w + r * 2, r * 2, r * 2))
  }
}
for (const { x, z, steps, seed } of towers) {
  const h = (k: number) => hash(seed, k, 5)
  const hue = [CYAN, PINK, VIOLET, ORANGE][Math.floor(h(7) * 3.4)]
  const walls: Paint = { color: '#0a0d1c', glow: 0.13, glowColor: '#ffffff', glowImage: `w${Math.floor(h(8) * 3)}`, rough: 0.3 }
  steps.forEach(({ foot, top, w, d }, k) => {
    city.box(walls, dark, v(x, foot, z), v(w, top - foot, d), BLOCK, Math.floor(h(9 + k) * 16) / 16)
    rim(x, top, z, w, d, lit(hue))
  })
  const roof = steps[steps.length - 1]
  if (roof.top > 60) {
    city.box(dark, dark, v(x, roof.top, z), v(0.25, 6, 0.25))
    city.box(lit('#ff2d2d', 0.3), lit('#ff2d2d', 0.3), v(x, roof.top + 6, z), v(0.6, 0.6, 0.6))
  }
}
for (const { min, max } of bridges) {
  const size = v(max.x - min.x, max.y - min.y, max.z - min.z), foot = v((min.x + max.x) / 2, min.y, (min.z + max.z) / 2)
  city.box({ color: '#0a0d1c', glow: 0.13, glowColor: '#ffffff', glowImage: 'w1', rough: 0.3 }, dark, foot, size, BLOCK)
  city.quad(dark, [min, v(max.x, min.y, min.z), v(max.x, min.y, max.z), v(min.x, min.y, max.z)], v(0, -1, 0))
  for (const y of [min.y + 0.14, max.y]) rim(foot.x, y, foot.z, size.x, size.z, lit(ORANGE))
}
// the start roof: a runway to the edge
const { p, w, d } = start
city.box({ color: '#0a0d1c', glow: 0.13, glowColor: '#ffffff', glowImage: 'w0', rough: 0.3 }, dark, v(p.x, 0, p.z), v(w, p.y, d), BLOCK)
rim(p.x, p.y, p.z, w, d, lit(CYAN), 0.2)
for (let i = 0; i < 7; i++) {
  const z = p.z - d / 2 + 5 + i * 2.7, paint = lit(i > 4 ? PINK : CYAN, 0.12 + i * 0.015)
  for (const s of [-1, 1]) city.quad(paint, [v(p.x, p.y + 0.03, z + 1.6), v(p.x + s * 3, p.y + 0.03, z), v(p.x + s * 3, p.y + 0.03, z + 0.6), v(p.x, p.y + 0.03, z + 2.2)], UP)
}
city.write('assets/models/city.glb', images)

// what stops the Explorer's camera, and the avatar: the boxes alone, without the lit edges that stick out of them
const solid = new Model()
for (const { min, max } of boxes) {
  const size = v(max.x - min.x, max.y - min.y, max.z - min.z), foot = v((min.x + max.x) / 2, min.y, (min.z + max.z) / 2)
  solid.box(dark, dark, foot, size)
  if (min.y > 0) solid.quad(dark, [min, v(max.x, min.y, min.z), v(max.x, min.y, max.z), v(min.x, min.y, max.z)], v(0, -1, 0))
}
solid.write('assets/models/solid.glb', {}, 'city_collider')

// a grapple point: a small bright core in a cage, big enough to read from 40 m
const anchor = new Model()
anchor.sphere(v(0, 0, 0), 0.55, { color: '#ffffff', glow: 0.22, glowColor: '#8ff4ff' }, 16, 8)
for (const axis of [v(1, 0, 0), UP, v(0, 0, 1)]) anchor.torus(v(0, 0, 0), axis, 1.15, 0.07, lit(CYAN, 0.18), 0, 1, 28)
anchor.write('assets/models/anchor.glb')

// what marks the point a rope would go to, seen face on: four corners round it
const marker = new Model()
for (let i = 0; i < 4; i++) marker.torus(v(0, 0, 0), v(0, 0, 1), 2.1, 0.13, lit('#ffd23d', 0.2), i / 4 + 0.03, i / 4 + 0.22, 48)
marker.write('assets/models/marker.glb')

gates.forEach(({ hue }, n) => {
  if (gates.findIndex((g) => g.hue === hue) !== n) return
  const gate = new Model()
  gate.torus(v(0, 0, 0), v(0, 0, 1), GATE_RADIUS, 0.16, { color: '#101428', glowColor: hue, glow: evenGlow(hue, 0.17) }, 0, 1, 72)
  gate.write(`assets/models/gate${n}.glb`)
  const spinner = new Model()
  for (let i = 0; i < 6; i++) spinner.torus(v(0, 0, 0), v(0, 0, 1), GATE_RADIUS + 0.7, 0.22, { color: '#101428', glowColor: hue, glow: evenGlow(hue, 0.17) }, i / 6, i / 6 + 0.09, 72)
  spinner.write(`assets/models/spinner${n}.glb`)
})

// points along +z
const arrow = new Model()
const tip: V = v(0, 0, 0.9), gold = lit('#ffd23d', 0.16)
for (const s of [-1, 1]) for (const y of [-0.12, 0.12]) {
  arrow.quad(gold, [tip, v(s * 0.6, y, -0.5), v(0, y, -0.15), v(0, y, -0.15)], norm(v(0, y, 0)))
}
arrow.write('assets/models/arrow.glb')

buildClips('assets/animations')
if (process.argv[2] !== 'models') buildAudio()
