// Moves the avatar with the simulated body. Each tick it gets, through AvatarMovement, the velocity that brings it to where
// the body will be at the end of the frame. The city has no physics colliders, so nothing else moves the avatar.
import { AssetLoad, AvatarMovement, AvatarMovementInfo, engine, InputModifier, Transform } from '@dcl/sdk/ecs'
import { movePlayerTo } from '~system/RestrictedActions'
import { add, clamp, cross, dist, dot, len, LEVEL, mad, mul, norm, Q, qAxis, qBetween, qMul, qSlerp, rotate, sub, UP, V, v, wrap, yawDir } from './sim/vec'
import { HALF, Swinger } from './sim/swinger'

const MAX_TICK = 0.1 // s; after a longer stall the body waits instead of leaping
const LATE_CATCH_UP = 0.5
const REPORT_STEP = 0.01 // m; the Explorer reports the avatar's position only once it has moved this far from the last report
const WALK_CLIP_SPEED = 1.5 // m/s of ground the clips cover at speed 1
const RUN_CLIP_SPEED = 10
const FLIP = 0.5 // s of somersault after a good release
export const HAND = v(0.17, 1.96, -0.03) // where the Swing clip holds the rope: tools/build-assets.ts prints it, with x the other way
const ANIM = 'assets/animations/'
const CLIPS = { idle: ANIM + 'Idle.glb', walk: ANIM + 'Walk.glb', run: ANIM + 'Run.glb', fall: ANIM + 'Jump_Fall_Loop.glb', flip: ANIM + 'Curl.glb', swing: ANIM + 'Swing.glb', fly: ANIM + 'Fly.glb' }
type Clip = keyof typeof CLIPS

let applied = 0 // s of movement the engine had applied when this tick began
let simulated = 0 // s the body has been simulated for
let facing = 0
let lean: Q = LEVEL
let legs = 0 // how far the Swing clip is through
let flip = 0 // s left of a somersault
let feet = v(0, 0, 0) // where they are to be at the end of this frame
let placing: { p: V; wait: number } | null = null

export const avatarRotation = () => qMul(lean, qAxis(UP, facing))
/** From the avatar's feet to the hand on the rope, and from there to `p`. */
export function handTo(p: V): { hand: V; rope: V } {
  const hand = rotate(avatarRotation(), HAND)
  return { hand, rope: sub(p, add(feet, hand)) }
}
export const somersault = () => { flip = FLIP }

export function initAvatar() {
  AssetLoad.create(engine.addEntity(), { assets: Object.values(CLIPS) })
  // The Explorer's own movement still runs behind this one. Without these it would open the glider in mid-air.
  InputModifier.create(engine.PlayerEntity, {
    mode: { $case: 'standard', standard: { disableJump: true, disableDoubleJump: true, disableGliding: true } }
  })
}

/** Seconds to simulate this tick, or undefined while the client reports no movement. */
export function movementTime(): { advance: number; step: number } | undefined {
  const info = AvatarMovementInfo.getOrNull(engine.PlayerEntity)
  if (!info) return undefined
  applied += info.previousStepTime
  // up to the end of the frame this tick's velocity is applied in
  const target = applied + info.stepTime
  const advance = Math.min(Math.max(target - simulated, 0), MAX_TICK)
  simulated = target
  return { advance, step: info.stepTime }
}

export function placeAvatar(centre: V, yaw: number) {
  facing = yaw
  lean = LEVEL
  flip = 0
  feet = sub(centre, v(0, HALF.y, 0))
  placing = { p: feet, wait: 0 }
  const ahead = add(centre, mul(yawDir(yaw), 20))
  void movePlayerTo({ newRelativePosition: placing.p, cameraTarget: ahead }).catch((e) => console.error('movePlayerTo failed', e))
}

/** True once the avatar has reached the place it was sent to. Until then the body waits. */
export function avatarPlaced(dt: number): boolean {
  if (!placing) return true
  placing.wait += dt
  const at = Transform.getOrNull(engine.PlayerEntity)?.position
  if (at && dist(at, placing.p) < 0.5) {
    placing = null
    return true
  }
  // no teleport (refused, or lost): fly there, nothing is in the way
  if (at && placing.wait > 1.5) send(mul(sub(placing.p, at), 4), 'fall', 1)
  else send(v(0, 0, 0), 'idle', 1)
  return false
}

/** Sends the velocity that takes the avatar along with the body, which moved for `advance` seconds. */
export function followBody(body: Swinger, advance: number, step: number, steer: V) {
  const at = Transform.getOrNull(engine.PlayerEntity)?.position
  if (!at || advance <= 0 || step <= 0) return
  flip -= advance
  const flat = v(body.velocity.x, 0, body.velocity.z), speed = len(flat)
  const look = body.grounded && len(steer) > 0.1 ? steer : speed > 1.5 ? flat : null
  if (look) facing = wrap(facing + wrap(Math.atan2(look.x, look.z) - facing) * (1 - Math.exp(-(body.grounded ? 14 : 8) * advance)))

  // on the rope it hangs in line with it, in the air it leans into the flight
  let over = LEVEL
  if (body.rope) over = qBetween(UP, norm(sub(body.rope.anchor, body.position)))
  else if (!body.grounded && speed > 3) over = qAxis(cross(UP, norm(flat)), clamp(speed / 60 - body.velocity.y / 60, -0.1, 0.9))
  lean = qSlerp(lean, over, 1 - Math.exp(-(body.rope ? 14 : 7) * advance))

  // it leans about its feet: move them, so that the middle of the body stays where it is
  const before = feet
  feet = mad(body.position, rotate(lean, UP), -HALF.y)
  let velocity = mul(sub(feet, before), 1 / advance)
  // On time, the avatar is exactly where the body was a frame ago and this is zero. When the scene missed a frame the
  // engine carried the last velocity on; half the difference per tick takes it out without a visible jerk.
  const error = sub(mad(feet, velocity, -step), at)
  // WORKAROUND(position-report): see WORKAROUNDS.md in marble-run.
  const real = Math.max(0, 1 - REPORT_STEP / Math.max(len(error), 1e-9))
  velocity = mad(velocity, error, (LATE_CATCH_UP * real) / step)

  if (body.rope) {
    legs += (clamp(0.5 + body.swing() / 110, 0, 0.99) - legs) * (1 - Math.exp(-9 * advance))
    send(velocity, 'swing', 0, legs)
  } else {
    legs = 0.4
    if (body.grounded) {
      const along = Math.max(0, dot(flat, yawDir(facing)))
      if (speed < 0.4) send(velocity, 'idle', 1)
      else if (along < 4) send(velocity, 'walk', Math.max(0.6, along / WALK_CLIP_SPEED))
      else send(velocity, 'run', clamp(along / RUN_CLIP_SPEED, 0.6, 2))
    } else if (flip > 0) send(velocity, 'flip', 1 / FLIP)
    else send(velocity, speed > 13 ? 'fly' : 'fall', 1)
  }
}

/** The avatar's rotation the way the engine takes it: yaw, then pitch, then roll, in degrees. Its z axis is the other way round. */
function engineAngles() {
  const q = avatarRotation(), x = -q.x, y = -q.y, { z, w } = q, DEG = 180 / Math.PI
  return {
    orientation: (Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)) * DEG + 360) % 360,
    tiltPitch: Math.asin(Math.max(-1, Math.min(1, 2 * (w * x - y * z)))) * DEG,
    tiltRoll: Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z)) * DEG
  }
}

function send(velocity: V, clip: Clip, speed: number, playbackTime?: number) {
  AvatarMovement.createOrReplace(engine.PlayerEntity, {
    velocity,
    ...engineAngles(),
    groundDirection: v(0, -1, 0),
    animation: { src: CLIPS[clip], speed, loop: true, idle: clip === 'idle', transitionSeconds: clip === 'flip' ? 0.08 : 0.18, playbackTime, sounds: [] }
  })
}
