// The ropes: how one is drawn, and those of the other players. A player tells the server when they grab a point or let go,
// and the server tells the rest.
import {
  AvatarAnchorPointType, AvatarAttach, engine, Entity, Material, MeshRenderer, PlayerIdentityData, Raycast, RaycastQueryType, RaycastResult, Transform
} from '@dcl/sdk/ecs'
import { Color3, Color4 } from '@dcl/sdk/math'
import { HAND } from './avatar'
import { onRope } from './room'
import { add, len, mul, norm, qBetween, qInv, qLook, rotate, sub, UP, V, v } from './sim/vec'

const HIDDEN = v(0, 0, 0)
const ROPE_SPEED = 260 // m/s it shoots out at
const LOST = 8 // s; the message that they let go never came

export function makeRope(parent: Entity): Entity {
  const rope = engine.addEntity()
  Transform.create(rope, { parent, scale: HIDDEN })
  MeshRenderer.setCylinder(rope)
  paintRope(rope, false)
  return rope
}
export function paintRope(rope: Entity, gold: boolean) {
  const c = Color3.fromHexString(gold ? '#ffd23d' : '#7ff2ff')
  Material.setPbrMaterial(rope, { albedoColor: Color4.create(c.r, c.g, c.b, 1), emissiveColor: c, emissiveIntensity: 2.2, castShadows: false })
}
export const hideRope = (rope: Entity) => { Transform.getMutable(rope).scale = HIDDEN }
/** From `hand` along `way`, `time` s after it was thrown. */
export function stretchRope(rope: Entity, hand: V, way: V, time: number) {
  const length = Math.min(len(way), time * ROPE_SPEED), dir = norm(way), t = Transform.getMutable(rope)
  t.position = add(hand, mul(dir, length / 2))
  t.rotation = qBetween(UP, dir)
  t.scale = v(0.07, length, 0.07)
}

type Other = { root: Entity; head: Entity; rope: Entity; grapple: number; time: number }
const others = new Map<string, Other>()

export function initRopes(grapples: V[]) {
  onRope((address, grapple) => {
    let other = others.get(address)
    if (!other) {
      const root = engine.addEntity()
      AvatarAttach.create(root, { avatarId: address, anchorPointId: AvatarAnchorPointType.AAPT_POSITION })
      // WORKAROUND(foreign-pose): see WORKAROUNDS.md in marble-run.
      // Another player's Transform holds the last packet, but the avatar is drawn gliding between packets. A ray that hits
      // nothing tells where: its result has the position and the direction the anchor was drawn with.
      const ray = (entity: Entity, localDirection: V) => Raycast.create(entity, {
        direction: { $case: 'localDirection', localDirection }, maxDistance: 1, queryType: RaycastQueryType.RQT_NONE, continuous: true
      })
      const head = engine.addEntity()
      Transform.create(head, { parent: root })
      ray(root, v(0, 0, 1))
      ray(head, UP)
      other = { root, head, rope: makeRope(root), grapple: -1, time: 0 }
      others.set(address, other)
    }
    other.grapple = grapple < grapples.length ? grapple : -1
    other.time = 0
  })
  engine.addSystem((dt) => {
    if (!others.size) return
    const here = new Set([...engine.getEntitiesWith(PlayerIdentityData)].map(([, { address }]) => address.toLowerCase()))
    for (const [address, other] of others) {
      if (!here.has(address)) {
        engine.removeEntityWithChildren(other.root)
        others.delete(address)
        continue
      }
      other.time += dt
      const drawn = RaycastResult.getOrNull(other.root), up = RaycastResult.getOrNull(other.head)?.direction
      if (other.grapple < 0 || other.time > LOST || !drawn?.globalOrigin || !drawn.direction || !up) {
        hideRope(other.rope)
        continue
      }
      // the rope hangs from the avatar, so the far end is turned into the avatar's own axes
      const far = rotate(qInv(qLook(drawn.direction, up)), sub(grapples[other.grapple], drawn.globalOrigin))
      stretchRope(other.rope, HAND, sub(far, HAND), other.time)
    }
  })
}
