// The course: a closed line through the city, the grapple points and gates along it, and the towers round it. The scene
// collides with these boxes and tools/build-assets.ts draws them.
import { add, clamp, cross, dist, mad, mul, norm, sub, UP, V, v } from './vec'

export const PARCELS = { x: 14, z: 14 }
export const SIZE = PARCELS.x * 16
export const BLOCK = 16
/** `corridor`: m each side of the line that no tower stands in unless it is well below; `clear`: m from the line down to
 *  the highest roof under it; `gap`: m from one grapple point to the next. */
type Section = { name: string; hue: string; corridor: number; clear: number; gap: number }
export const SECTIONS: Section[] = [
  { name: 'The Avenue', hue: '#00e5ff', corridor: 12, clear: 19, gap: 25 },
  { name: 'The Climb', hue: '#a24dff', corridor: 12, clear: 22, gap: 22 },
  { name: 'The Spire', hue: '#ff2d95', corridor: 13, clear: 34, gap: 24 },
  { name: 'The Dive', hue: '#ff5a3d', corridor: 9, clear: 19, gap: 60 },
  { name: 'The Undercity', hue: '#ffb700', corridor: 10, clear: 12, gap: 25 },
  { name: 'The Way Home', hue: '#22ff9d', corridor: 12, clear: 19, gap: 23 }
]
const [AVENUE, CLIMB, SPIRE, DIVE, UNDER, HOME] = [0, 1, 2, 3, 4, 5]
const POINTS: [number, number, number, number][] = [ // x, height, z of the line, and the section from there on
  [36, 52, 34, AVENUE], [33, 50, 80, AVENUE], [34, 54, 130, AVENUE], [42, 60, 172, CLIMB], [68, 68, 193, CLIMB], [110, 82, 196, CLIMB], [152, 96, 190, CLIMB],
  [181, 103, 163, SPIRE], [185, 106, 130, SPIRE], [158, 107, 103, SPIRE], [131, 108, 130, SPIRE], [158, 109, 157, SPIRE], [185, 109, 130, SPIRE],
  [190, 102, 98, DIVE], [189, 80, 72, DIVE], [185, 57, 48, DIVE], [165, 42, 30, UNDER], [130, 31, 28, UNDER], [98, 28, 31, UNDER], [78, 29, 50, UNDER],
  [74, 30, 92, UNDER], [76, 30, 134, UNDER], [90, 32, 158, UNDER], [109, 34, 158, UNDER], [121, 36, 136, UNDER], [120, 38, 102, HOME], [112, 44, 72, HOME],
  [92, 50, 50, HOME], [68, 52, 32, HOME]
]
const SPIRE_AT = { x: 158, z: 130, w: 15, top: 144 }
const GATE_GAP = 50
export const GATE_RADIUS = 9
const FINISH_HUE = '#ffffff'

export type Box = { min: V; max: V }
export type Gate = { p: V; dir: V; hue: string; section: number; s: number }
export type LinePoint = { p: V; dir: V; s: number; section: number }
export type Tower = { x: number; z: number; steps: { foot: number; top: number; w: number; d: number }[]; seed: number }

export const hash = (x: number, y: number, k = 0) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453
  return s - Math.floor(s)
}

function buildLine(): LinePoint[] {
  const n = POINTS.length, at = (i: number) => { const [x, y, z] = POINTS[((i % n) + n) % n]; return v(x, y, z) }
  const raw: { p: V; section: number }[] = []
  for (let i = 0; i < n; i++) for (let k = 0; k < 60; k++) {
    const t = k / 60, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    const w = [2 * t * t - t - t ** 3, 3 * t ** 3 - 5 * t * t + 2, 4 * t * t + t - 3 * t ** 3, t ** 3 - t * t].map((x) => x / 2)
    raw.push({ p: add(add(mul(a, w[0]), mul(b, w[1])), add(mul(c, w[2]), mul(d, w[3]))), section: POINTS[i][3] })
  }
  const line: LinePoint[] = []
  let s = 0, next = 0
  raw.forEach(({ p, section }, i) => {
    const q = raw[(i + 1) % raw.length].p
    if (s >= next) { line.push({ p, dir: norm(sub(q, p)), s, section }); next += 1 }
    s += dist(p, q)
  })
  return line
}

export function buildCity() {
  const line = buildLine(), length = line.length
  const on = (s: number) => line[((Math.round(s) % length) + length) % length]
  /** How sharply the line turns there: positive to the right, radians in 24 m. */
  const bend = (s: number) => { const a = on(s - 12).dir, b = on(s + 12).dir; return Math.atan2(a.z * b.x - a.x * b.z, a.x * b.x + a.z * b.z) }

  const boxes: Box[] = []
  const block = (min: V, max: V) => { const b = { min, max }; boxes.push(b); return b }
  const anchors: V[] = []
  const bridges: Box[] = []
  for (let s = 9, i = 0; s < length - 8; i++) {
    const { p, dir, section } = on(s), side = norm(cross(UP, dir)), turn = bend(s)
    // inside the bends, and from side to side on the straights
    const out = Math.abs(turn) > 0.25 ? clamp(turn * 11, -9, 9) : i % 2 ? 4 : -4
    const at = add(mad(p, side, out), v(0, 20 + 2 * hash(i, 3), 0))
    s += SECTIONS[section].gap
    // where the line meets itself one point serves both ways
    if (anchors.some((a) => dist(a, at) < 12)) continue
    anchors.push(at)
    // the points of the low part hang under bridges, square to it
    const [ax, az] = [Math.abs(dir.x), Math.abs(dir.z)]
    if (section === UNDER && Math.max(ax, az) > 0.93) {
      const half = az > ax ? v(17, 0, 3) : v(3, 0, 17)
      bridges.push(block(v(p.x - half.x, at.y + 0.7, p.z - half.z), v(p.x + half.x, at.y + 3.2, p.z + half.z)))
    }
  }
  const gates: Gate[] = []
  const gateCount = Math.round(length / GATE_GAP)
  for (let i = 0; i < gateCount; i++) {
    const at = 24 + (i * length) / gateCount, { p, dir, section } = on(at)
    gates.push({ p, dir, hue: i === gateCount - 1 ? FINISH_HUE : SECTIONS[section].hue, section, s: at })
  }

  // the roof the race starts on: it stands under the line, long side along it
  const start = { p: v(36, 46, 32), w: 20, d: 24 }
  const towers: Tower[] = []
  block(v(start.p.x - start.w / 2, 0, start.p.z - start.d / 2), v(start.p.x + start.w / 2, start.p.y, start.p.z + start.d / 2))
  for (let i = 0; i < SIZE / BLOCK; i++) for (let j = 0; j < SIZE / BLOCK; j++) {
    const h = (k: number) => hash(i, j, k)
    const w = 9.5 + 3 * h(1), d = 9.5 + 3 * h(2), x = (i + 0.5) * BLOCK + (h(3) - 0.5) * 1.5, z = (j + 0.5) * BLOCK + (h(4) - 0.5) * 1.5
    if (Math.abs(x - start.p.x) < (start.w + w) / 2 + 2 && Math.abs(z - start.p.z) < (start.d + d) / 2 + 2) continue
    if (Math.abs(x - SPIRE_AT.x) < (SPIRE_AT.w + w) / 2 + 1 && Math.abs(z - SPIRE_AT.z) < (SPIRE_AT.w + d) / 2 + 1) continue
    let limit = 134, near = 1e9, low = false
    for (const { p, section } of line) {
      const { corridor, clear } = SECTIONS[section]
      const gap = Math.hypot(Math.max(0, Math.abs(p.x - x) - w / 2), Math.max(0, Math.abs(p.z - z) - d / 2))
      if (gap < near) { near = gap; low = section === UNDER || section === DIVE }
      if (gap < corridor) limit = Math.min(limit, p.y - clear)
    }
    // walls along the line, lower further off, and higher where it runs deep
    const want = near < 9 || limit < 100 ? limit * (0.55 + 0.45 * h(5)) : (low ? 66 : 52) + 70 * h(5) * (near < 22 ? 1 : 0.7)
    const height = Math.min(limit, want)
    if (height < 6) continue
    const count = height > 60 ? 3 : height > 30 ? 2 : 1
    const steps: Tower['steps'] = []
    let foot = 0
    for (let k = 0; k < count; k++) {
      const top = count === 1 ? height : height * (count === 2 ? [0.7, 1] : [0.55, 0.85, 1])[k], narrow = 1 - k * 0.2
      steps.push({ foot, top, w: w * narrow, d: d * narrow })
      block(v(x - (w * narrow) / 2, foot, z - (d * narrow) / 2), v(x + (w * narrow) / 2, top, z + (d * narrow) / 2))
      foot = top
    }
    towers.push({ x, z, steps, seed: i * 100 + j })
  }
  {
    const { x, z, w, top } = SPIRE_AT, steps = [{ foot: 0, top: 70, w, d: w }, { foot: 70, top: 118, w: 12, d: 12 }, { foot: 118, top, w: 7, d: 7 }]
    for (const t of steps) block(v(x - t.w / 2, t.foot, z - t.d / 2), v(x + t.w / 2, t.top, z + t.d / 2))
    towers.push({ x, z, steps, seed: 77 })
  }
  const spawn = v(start.p.x, start.p.y, start.p.z - 6)
  return { line, length, anchors, gates, start, towers, bridges, boxes, spawn, spawnYaw: 0 }
}
export type City = ReturnType<typeof buildCity>

/** Boxes by the block they touch, for quick looks. */
export class World {
  private cells = new Map<number, Box[]>()
  constructor(readonly boxes: Box[]) {
    for (const b of boxes) {
      for (let i = Math.floor(b.min.x / BLOCK); i <= Math.floor(b.max.x / BLOCK); i++) for (let j = Math.floor(b.min.z / BLOCK); j <= Math.floor(b.max.z / BLOCK); j++) {
        const key = i * 1000 + j, cell = this.cells.get(key)
        if (cell) cell.push(b)
        else this.cells.set(key, [b])
      }
    }
  }
  /** Boxes near a spot. */
  near(p: V, reach: number): Set<Box> {
    const found = new Set<Box>()
    for (let i = Math.floor((p.x - reach) / BLOCK); i <= Math.floor((p.x + reach) / BLOCK); i++) for (let j = Math.floor((p.z - reach) / BLOCK); j <= Math.floor((p.z + reach) / BLOCK); j++) {
      this.cells.get(i * 1000 + j)?.forEach((b) => found.add(b))
    }
    return found
  }
  /** The share of the way from `a` to `b` that is clear. */
  sight(a: V, b: V, grow = 0): number {
    let clear = 1
    const d = sub(b, a)
    for (const { min, max } of this.boxes) {
      let from = 0, to = clear
      for (const k of ['x', 'y', 'z'] as const) {
        const lo = min[k] - grow - a[k], hi = max[k] + grow - a[k]
        if (Math.abs(d[k]) < 1e-9) { if (lo > 0 || hi < 0) from = 2; continue }
        const [s, t] = d[k] > 0 ? [lo / d[k], hi / d[k]] : [hi / d[k], lo / d[k]]
        from = Math.max(from, s)
        to = Math.min(to, t)
      }
      if (from < to) clear = from
    }
    return clear
  }
}
