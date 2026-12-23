// The city, the grapple points, the gates and the rope.
import { Billboard, ColliderLayer, engine, Entity, GltfContainer, TextShape, Transform } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { add, dist, dot, len, mul, norm, qAxis, qInv, qLook, sub, UP, V, v, yawDir } from './sim/vec'
import { City, GATE_RADIUS } from './sim/city'
import { Swinger } from './sim/swinger'
import { avatarRotation, handTo } from './avatar'
import { hideRope, makeRope, paintRope, stretchRope } from './ropes'
import { viewYaw } from './camera'

const HIDDEN = v(0, 0, 0)
type GateProp = { root: Entity; spinner: Entity; angle: number; kick: number; size: number }
const gates: GateProp[] = []
let anchors: { entity: Entity; at: V; pulse: number }[] = []
let marker: Entity
let arrow: Entity
let planet: Entity
let ropeRoot: Entity
let rope: Entity
let gold = false
let clock = 0

function model(name: string, position: V, parent?: Entity) {
  const entity = engine.addEntity()
  Transform.create(entity, { position, parent })
  GltfContainer.create(entity, { src: `assets/models/${name}.glb`, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  return entity
}

export function initProps(city: City) {
  model('city', v(0, 0, 0))
  // the body below keeps the player out of the towers by itself: these are for the camera, which stops at both layers together
  const solid = engine.addEntity()
  Transform.create(solid)
  GltfContainer.create(solid, { src: 'assets/models/solid.glb', invisibleMeshesCollisionMask: ColliderLayer.CL_POINTER | ColliderLayer.CL_PHYSICS })
  planet = model('planet', v(88, 134, 96))
  Transform.getMutable(planet).scale = v(0.7, 0.7, 0.7)
  anchors = city.anchors.map((at) => ({ entity: model('anchor', at), at, pulse: 0 }))
  marker = model('marker', HIDDEN)
  Billboard.create(marker)
  arrow = model('arrow', HIDDEN)
  city.gates.forEach(({ p, dir, hue }) => {
    const root = engine.addEntity(), n = city.gates.findIndex((g) => g.hue === hue)
    Transform.create(root, { position: p, rotation: qLook(dir, norm(sub(UP, mul(dir, dir.y)))), scale: HIDDEN })
    model(`gate${n}`, HIDDEN, root)
    if (gates.length === city.gates.length - 1) {
      const sign = engine.addEntity()
      Transform.create(sign, { parent: root, position: v(0, GATE_RADIUS + 2.6, 0) })
      TextShape.create(sign, { text: 'FINISH', fontSize: 22, textColor: Color4.White(), outlineWidth: 0.15, outlineColor: Color4.Black() })
    }
    gates.push({ root, spinner: model(`spinner${n}`, HIDDEN, root), angle: 0, kick: 0, size: 0 })
  })
  // the rope hangs from the avatar, so that it never lags behind the hand
  ropeRoot = engine.addEntity()
  Transform.create(ropeRoot, { parent: engine.PlayerEntity })
  rope = makeRope(ropeRoot)
}

export const kickGate = (index: number) => { gates[index].kick = 1 }
export const pulseAnchor = (index: number) => { anchors[index].pulse = 1 }

export function updateProps(city: City, body: Swinger, next: number, dt: number) {
  clock += dt
  Transform.getMutable(planet).rotation = qAxis(norm(v(0.2, 1, 0.1)), clock * 0.05)
  // the next gate full size, the one after it small, the rest away
  gates.forEach((g, i) => {
    const after = (i - next + gates.length) % gates.length
    const want = after === 0 ? 1 : after === 1 ? 0.5 : 0
    if (g.size < 0.001 && want === 0 && g.kick < 0.01) return
    g.kick *= Math.exp(-5 * dt)
    // a gate just flown through bursts outwards before it goes
    g.size += (want - g.size) * (1 - Math.exp(-(g.kick > 0.05 ? 3 : 9) * dt))
    if (want === 0 && g.size < 0.02) g.size = 0
    const s = g.size * (1 + 0.4 * g.kick + (after === 0 ? 0.03 * Math.sin(clock * 6) : 0))
    Transform.getMutable(g.root).scale = v(s, s, s)
    g.angle += (0.7 + 14 * g.kick) * dt
    Transform.getMutable(g.spinner).rotation = qAxis(v(0, 0, 1), g.angle)
  })
  for (const a of anchors) {
    if (a.pulse < 0.01) continue
    a.pulse *= Math.exp(-6 * dt)
    const s = 1 + a.pulse * 0.9
    Transform.getMutable(a.entity).scale = v(s, s, s)
  }
  const t = Transform.getMutable(marker), aimed = body.target >= 0 ? city.anchors[body.target] : null
  if (aimed) {
    // as large on the screen near as far
    const s = (0.75 + dist(aimed, body.position) / 45) * (1 + 0.08 * Math.sin(clock * 11))
    t.position = aimed
    t.scale = v(s, s, s)
  } else t.scale = HIDDEN

  // an arrow over the head when the next gate is out of view
  const to = sub(city.gates[next].p, body.position), a = Transform.getMutable(arrow)
  if (len(to) > 12 && dot(norm(v(to.x, 0, to.z)), yawDir(viewYaw())) < 0.8) {
    const along = norm(to), side = norm(v(along.z, 0, -along.x)), s = 1.1 + 0.12 * Math.sin(clock * 9)
    a.position = add(body.position, v(0, 2.6, 0))
    a.rotation = qLook(along, norm({ x: along.y * side.z, y: along.z * side.x - along.x * side.z, z: -along.y * side.x }))
    a.scale = v(s, s, s)
  } else a.scale = HIDDEN

    if (!body.rope) { hideRope(rope); return }
  if (gold !== body.sweet()) paintRope(rope, (gold = !gold))
  Transform.getMutable(ropeRoot).rotation = qInv(avatarRotation())
  const { hand, rope: way } = handTo(body.rope.anchor)
  stretchRope(rope, hand, way, body.rope.time)
}
