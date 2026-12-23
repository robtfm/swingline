// Effects round the player. Everything here is only for show.
import {
  Billboard, engine, Entity, LightSource, Material, MaterialTransparencyMode, MeshRenderer, ParticleSystem, PBParticleSystem_BlendMode,
  PBParticleSystem_SimulationSpace, TextShape, Transform
} from '@dcl/sdk/ecs'
import { Color3, Color4 } from '@dcl/sdk/math'
import { add, clamp, cross, len, mad, mul, norm, qBetween, UP, V, v } from './sim/vec'
import { HALF, Swinger } from './sim/swinger'
import { cameraPosition, speedAlongView } from './camera'

const HIDDEN = v(0, 0, 0)
const tint4 = (hex: string, a = 1) => { const c = Color3.fromHexString(hex); return Color4.create(c.r, c.g, c.b, a) }

// ---------------------------------------------------------------- particles
type Emitter = { entity: Entity; count: number }
const burstOf = (count: number) => ({ values: [{ time: 0, count, cycles: 1, interval: 0.01, probability: 1 }] })

function emitter(texture: string, o: { life: number; size: [number, number]; end: number; speed: [number, number]; gravity: number; color: string; fade?: string; max: number; radius: number }): Emitter {
  const entity = engine.addEntity()
  Transform.create(entity, { position: v(80, 60, 110) })
  ParticleSystem.create(entity, {
    active: true, rate: 0, maxParticles: o.max, lifetime: o.life, gravity: o.gravity, loop: true, billboard: true,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD, simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    initialSize: { start: o.size[0], end: o.size[1] }, sizeOverTime: { start: 1, end: o.end },
    initialVelocitySpeed: { start: o.speed[0], end: o.speed[1] },
    initialColor: { start: tint4(o.color), end: tint4(o.color) },
    colorOverTime: { start: Color4.White(), end: tint4(o.fade ?? '#ffffff', 0) },
    shape: { $case: 'sphere', sphere: { radius: o.radius } },
    texture: { src: `assets/ui/${texture}.png` },
    bursts: burstOf(0)
  })
  return { entity, count: 0 }
}
/** The engine lets a burst go whenever its list changes, so the same count twice running gets one more. */
function fire(e: Emitter, at: V, count: number, color?: string) {
  e.count = count === e.count ? count + 1 : count
  Transform.getMutable(e.entity).position = at
  const p = ParticleSystem.getMutable(e.entity)
  p.bursts = burstOf(e.count)
  if (color) p.initialColor = { start: tint4(color), end: tint4(color) }
}

let sparks: Emitter
let glitter: Emitter
let confetti: Emitter[]
let trail: Entity
let trailRate = -1
let trailHue = ''
let light: Entity

// ---------------------------------------------------------------- shock rings
type Ring = { entity: Entity; age: number; life: number; size: number; hue: string }
const rings: Ring[] = []
function ring(at: V, normal: V, size: number, hue: string, life = 0.5) {
  const r = rings.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b))
  Object.assign(r, { age: 0, life, size, hue })
  const t = Transform.getMutable(r.entity)
  t.position = mad(at, normal, 0.12)
  t.rotation = qBetween(v(0, 0, 1), normal)
}
const ringPaint = (hue: string, a: number) => ({
  texture: { tex: { $case: 'texture' as const, texture: { src: 'assets/ui/shockwave.png' } } },
  emissiveTexture: { tex: { $case: 'texture' as const, texture: { src: 'assets/ui/shockwave.png' } } },
  albedoColor: tint4(hue, a), emissiveColor: Color3.fromHexString(hue), emissiveIntensity: 1.6 * a,
  transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, metallic: 0, roughness: 1, castShadows: false
})

// ---------------------------------------------------------------- floating words
type Popup = { entity: Entity; age: number; at: V }
const popups: Popup[] = []
export function popup(text: string, at: V, hue: string, size = 5) {
  const p = popups.shift()!
  popups.push(p)
  Object.assign(p, { age: 0, at })
  const t = TextShape.getMutable(p.entity)
  t.text = text
  t.textColor = tint4(hue)
  t.fontSize = size
}

// ---------------------------------------------------------------- speed streaks: thin lights that stand still in the air while the player flies past
type Streak = { entity: Entity; at: V; live: boolean }
const streaks: Streak[] = []
const STREAK_FROM = 13 // m/s
let streakTurn = 0

export function initFx() {
  sparks = emitter('dot', { life: 0.65, size: [0.1, 0.32], end: 0.1, speed: [3, 13], gravity: 1.3, color: '#ffd27a', fade: '#ff5a1f', max: 400, radius: 0.35 })
  glitter = emitter('star', { life: 0.7, size: [0.25, 0.7], end: 0.05, speed: [1.5, 6], gravity: 0.15, color: '#ffd23d', max: 300, radius: 0.4 })
  confetti = ['#ff2d95', '#00e5ff', '#ffe14d'].map((color) =>
    emitter('dot', { life: 1.8, size: [0.18, 0.4], end: 0.4, speed: [5, 17], gravity: 0.7, color, max: 300, radius: 2.5 }))

  trail = engine.addEntity()
  Transform.create(trail, { parent: engine.PlayerEntity, position: v(0, HALF.y, 0) })
  ParticleSystem.create(trail, {
    active: true, rate: 0, maxParticles: 260, lifetime: 0.75, gravity: 0, loop: true, billboard: true,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD, simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    initialSize: { start: 0.2, end: 0.5 }, sizeOverTime: { start: 1, end: 0.05 }, initialVelocitySpeed: { start: 0, end: 0.6 },
    initialColor: { start: tint4('#00e5ff', 0.5), end: tint4('#00e5ff', 0.5) }, colorOverTime: { start: Color4.create(1, 1, 1, 0.7), end: Color4.create(1, 1, 1, 0) },
    shape: { $case: 'sphere', sphere: { radius: 0.2 } }, texture: { src: 'assets/ui/dot.png' }
  })
  light = engine.addEntity()
  Transform.create(light, { parent: engine.PlayerEntity, position: v(0, 1.4, 0) })
  LightSource.create(light, { type: LightSource.Type.Point({}), color: Color3.fromHexString('#00e5ff'), intensity: 9000, range: 16, shadow: false })

  for (let i = 0; i < 6; i++) {
    const entity = engine.addEntity()
    Transform.create(entity, { scale: HIDDEN })
    MeshRenderer.setPlane(entity)
    Material.setPbrMaterial(entity, ringPaint('#ffffff', 0))
    rings.push({ entity, age: 1, life: 1, size: 1, hue: '#ffffff' })
  }
  for (let i = 0; i < 6; i++) {
    const entity = engine.addEntity()
    Transform.create(entity, { scale: HIDDEN })
    TextShape.create(entity, { text: '', fontSize: 5, outlineWidth: 0.15, outlineColor: Color4.create(0.02, 0.02, 0.08, 1) })
    Billboard.create(entity)
    popups.push({ entity, age: 9, at: HIDDEN })
  }
  for (let i = 0; i < 30; i++) {
    const entity = engine.addEntity()
    Transform.create(entity, { scale: HIDDEN })
    MeshRenderer.setBox(entity)
    const hue = ['#9fe8ff', '#ff9fd0', '#c9b0ff'][i % 3]
    Material.setPbrMaterial(entity, { albedoColor: tint4(hue, 0.55), emissiveColor: Color3.fromHexString(hue), emissiveIntensity: 1.1, transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND, castShadows: false })
    streaks.push({ entity, at: HIDDEN, live: false })
  }
}

// ---------------------------------------------------------------- what happens when
export function landed(body: Swinger, strength: number) {
  const at = mad(body.position, UP, -HALF.y)
  ring(at, UP, 3 + 8 * strength, '#7ff2ff', 0.45)
  fire(sparks, at, Math.round(8 + 40 * strength), '#ffd27a')
}
export function struck(body: Swinger, strength: number) {
  fire(sparks, body.position, Math.round(15 + 50 * strength), '#ff6a88')
}
export function letGoWell(body: Swinger, chain: number) {
  ring(body.position, norm(body.velocity), 5 + Math.min(6, chain), '#ffd23d', 0.45)
  fire(glitter, body.position, 24 + 6 * Math.min(8, chain), '#ffd23d')
  popup(chain > 1 ? `PERFECT x${chain}` : 'PERFECT', add(body.position, v(0, 1.6, 0)), '#ffd23d', 3 + Math.min(2.5, chain * 0.3))
}
export function grabbed(at: V) {
  fire(sparks, at, 18, '#9ff6ff')
  ring(at, UP, 5, '#7ff2ff', 0.35)
}
export function gatePassed(at: V) {
  confetti.forEach((c) => fire(c, at, 30))
}
export function respawned(at: V, hue: string) {
  ring(at, UP, 8, hue, 0.8)
  fire(glitter, at, 50, hue)
}

export function updateFx(body: Swinger, hue: string, dt: number) {
  const speed = len(body.velocity)
  // trail
  const rate = speed < 8 ? 0 : Math.round(clamp(speed / 30, 0.1, 1) * 12) * 18
  if (rate !== trailRate || hue !== trailHue) {
    const p = ParticleSystem.getMutable(trail)
    p.rate = trailRate = rate
    const c = tint4(hue, 0.5)
    p.initialColor = { start: c, end: c }
    if (hue !== trailHue) LightSource.getMutable(light).color = Color3.fromHexString(hue)
    trailHue = hue
  }
  // rings
  for (const r of rings) {
    if (r.age >= r.life) continue
    r.age += dt
    const t = clamp(r.age / r.life, 0, 1), size = r.size * (1 - (1 - t) ** 3)
    Transform.getMutable(r.entity).scale = t >= 1 ? HIDDEN : v(size, size, 1)
    if (t < 1) Material.setPbrMaterial(r.entity, ringPaint(r.hue, (1 - t) ** 1.5))
  }
  // words
  for (const p of popups) {
    if (p.age > 1) continue
    p.age += dt
    const s = p.age > 0.95 ? 0 : p.age < 0.12 ? 0.4 + (p.age / 0.12) * 0.9 : 1.3 - 0.3 * clamp((p.age - 0.12) / 0.15, 0, 1)
    const t = Transform.getMutable(p.entity)
    t.position = add(p.at, v(0, 2.2 * p.age, 0))
    t.scale = v(s, s, s)
  }
  updateStreaks(body, speed)
}

function updateStreaks(body: Swinger, speed: number) {
  const along = norm(body.velocity)
  const eye = cameraPosition()
  const wanted = Math.round(streaks.length * clamp((speedAlongView(body.velocity) - STREAK_FROM) / 14, 0, 1))
  let live = 0
  for (const s of streaks) {
    if (!s.live) continue
    const d = v(s.at.x - eye.x, s.at.y - eye.y, s.at.z - eye.z)
    if (live >= wanted || d.x * along.x + d.y * along.y + d.z * along.z < 0) {
      s.live = false
      Transform.getMutable(s.entity).scale = HIDDEN
    } else live++
  }
  // two a tick at most, so they do not come in rows
  for (const s of streaks) {
    if (live >= wanted || streakTurn >= 2) break
    if (s.live) continue
    const side = norm(cross(UP, along)), top = cross(along, side)
    const a = Math.random() * 2 * Math.PI, r = 5 + 8 * Math.random()
    s.at = add(mad(body.position, along, 16 + 30 * Math.random()), add(mul(side, r * Math.cos(a)), mul(top, r * Math.sin(a) * 0.8 + 1.5)))
    s.live = true
    const t = Transform.getMutable(s.entity)
    t.position = s.at
    t.rotation = qBetween(v(0, 0, 1), along)
    t.scale = v(0.045, 0.045, speed * 0.16)
    live++
    streakTurn++
  }
  streakTurn = 0
}
