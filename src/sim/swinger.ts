// The player's body: runs on roofs, falls, and swings on a rope. No SDK import, so tools/bot.ts can play it too.
import { add, clamp, dist, dot, len, mad, mul, norm, sub, V, v, wrap } from './vec'
import { City, World } from './city'

export const HALF = v(0.35, 0.9, 0.35) // of the body, about its middle
export const GRAVITY = 23
const STEP = 1 / 240
const RUN_SPEED = 11
const RUN_ACCEL = 50
const SLIDE = 9 // m/s², how fast a landing faster than a run slows to one
const JUMP = 11.5
const AIR_ACCEL = 9 // from the keys
const AIR_LIMIT = 17 // m/s along the keys, above which they no longer speed you up
const TURN = 1.5 // rad/s, the most the keys bend the flight without slowing it
const DRAG = 0.0075 // 1/m, of the square of the speed
export const REACH = 68 // m, the longest rope: enough to get back up from the low roofs
const SHORTEST = 9
const REEL = 2.5 // m/s the rope pulls in
const REEL_TO = 0.72 // of its first length
const LONG = 32 // m; a rope longer than this winches in fast
const WINCH = 9 // m/s
const REEL_LIMIT = 36 // m/s of flight, above which the rope pulls in no more
const KEEP = 0.85 // of the speed at least, when a rope first pulls tight
const REGRAB = 0.7 // s before the same point can be taken again
const BUFFER = 0.28 // s that the key is held before a rope goes out by itself
const VAULT = 1.4 // m, a ledge this low is stepped onto
const WALL_JUMP = 9
/** A release with the rope this far over the top of its swing, in degrees, is a good one. */
export const SWEET: [number, number] = [28, 62]
const SWEET_BOOST = 3

export type Input = { steer: V; hold: boolean; view: V }
export type Happening =
  | { kind: 'grab' | 'release' | 'perfect' | 'jump' | 'wall-jump' | 'vault' | 'street' }
  | { kind: 'land' | 'hit'; strength: number }
export type Rope = { index: number; anchor: V; length: number; full: number; time: number; tight: boolean }
const flat = (a: V) => v(a.x, 0, a.z)

export class Swinger {
  position: V
  velocity = v(0, 0, 0)
  rope: Rope | null = null
  grounded = false
  /** which grapple point a rope would go to now, -1 for none */
  target = -1
  airTime = 0
  /** good releases in a row */
  chain = 0
  events: Happening[] = []
  /** where the course goes next: breaks ties between grapple points */
  goal: V | null = null
  private wall: { normal: V; time: number } | null = null
  private held = false
  private holding = 0
  private left = { index: -1, time: 9 }

  constructor(readonly city: City, readonly world: World) {
    this.position = add(city.spawn, v(0, HALF.y, 0))
  }

  place(p: V, velocity = v(0, 0, 0)) {
    this.position = p
    this.velocity = velocity
    this.rope = null
    this.grounded = false
    this.airTime = 0
    this.chain = 0
    this.wall = null
    this.left = { index: -1, time: 9 }
    this.holding = 0
  }

  advance(dt: number, input: Input) {
    this.target = this.rope ? -1 : this.choose(input)
    this.keys(dt, input)
    const steps = Math.max(1, Math.ceil(dt / STEP))
    for (let i = 0; i < steps; i++) this.step(dt / steps, input.steer)
  }

  private keys(dt: number, { hold }: Input) {
    const pressed = hold && !this.held
    this.held = hold
    this.holding = hold ? this.holding + dt : 0
    if (this.rope) {
      if (!hold) this.release()
      return
    }
    if (pressed && (this.grounded || (this.airTime < 0.12 && this.velocity.y <= 0))) {
      this.velocity = v(this.velocity.x, JUMP, this.velocity.z)
      this.grounded = false
      this.airTime = 0.12
      this.events.push({ kind: 'jump' })
    } else if (!this.grounded && this.target >= 0 && (pressed || this.holding > BUFFER)) this.grab(this.target)
    else if (pressed && this.wall && this.wall.time < 0.2) {
      const out = this.wall.normal, along = mad(this.velocity, out, -dot(this.velocity, out))
      this.velocity = add(mad(flat(along), out, WALL_JUMP), v(0, JUMP, 0))
      this.wall = null
      this.events.push({ kind: 'wall-jump' })
    }
  }

  /** The grapple point that suits the way the player flies, steers and looks. */
  private choose({ steer, view }: Input): number {
    const p = this.position, run = flat(this.velocity)
    let aim = add(mul(norm(flat(view)), 1.2), add(mul(steer, 0.6), mul(run, 0.6 / Math.max(12, len(run)))))
    if (this.goal) aim = mad(aim, norm(flat(sub(this.goal, p))), 0.3)
    aim = norm(aim)
    // hardly moving, as when facing a wall on a low roof, any point in sight will do
    const ahead = this.pick(aim, 0.25)
    return ahead < 0 && len(run) < 12 ? this.pick(aim, -1) : ahead
  }
  private pick(aim: V, least: number): number {
    const p = this.position
    let best = -1, most = -9
    this.city.anchors.forEach((a, i) => {
      if (i === this.left.index && this.left.time < REGRAB) return
      const to = sub(a, p), d = len(to)
      if (d > REACH || d < 6 || to.y < 5) return
      const ahead = dot(norm(flat(to)), aim)
      if (ahead < least) return
      const score = 1 + ahead - Math.abs(d - 25) / 24 + (i === this.target ? 0.12 : 0)
      if (score > most && this.world.sight(p, a) >= 1) { most = score; best = i }
    })
    return best
  }

  private grab(index: number) {
    const anchor = this.city.anchors[index], length = dist(anchor, this.position)
    this.rope = { index, anchor, length, full: length, time: 0, tight: false }
    this.target = -1
    this.events.push({ kind: 'grab' })
  }

  /** How far the rope is over from hanging straight down, in degrees; positive on the way up. */
  swing(): number {
    if (!this.rope) return 0
    const n = norm(sub(this.position, this.rope.anchor))
    return (Math.acos(clamp(-n.y, -1, 1)) * 180) / Math.PI * (dot(flat(n), this.velocity) >= 0 ? 1 : -1)
  }
  sweet() {
    const a = this.swing()
    return this.rope !== null && a > SWEET[0] && a < SWEET[1] && this.velocity.y > 2 && len(this.velocity) > 13
  }

  private release() {
    const good = this.sweet()
    this.left = { index: this.rope!.index, time: 0 }
    this.rope = null
    this.airTime = 0.2
    if (good) {
      this.chain++
      const go = norm(flat(this.velocity)) // onwards, not up over the next gate
      this.velocity = mad(this.velocity, go, SWEET_BOOST)
    } else this.chain = 0
    this.events.push({ kind: good ? 'perfect' : 'release' })
  }

  private step(h: number, steer: V) {
    this.left.time += h
    if (this.wall) this.wall.time += h
    let vel = this.velocity
    const push = len(steer)
    if (this.grounded) {
      const run = flat(vel), speed = len(run), want = mul(steer, RUN_SPEED), gap = sub(want, run)
      const rate = push > 0.1 ? (speed > RUN_SPEED && dot(run, steer) > 0 ? SLIDE : RUN_ACCEL) : 30
      const moved = len(gap) <= rate * h ? want : mad(run, norm(gap), rate * h)
      vel = v(moved.x, vel.y, moved.z)
    } else {
      this.airTime += h
      if (push > 0.1) {
        const run = flat(vel), speed = len(run)
        // bend the flight towards the keys, all of it kept, then push
        if (speed > 3) {
          const off = wrap(Math.atan2(steer.x, steer.z) - Math.atan2(run.x, run.z))
          if (Math.abs(off) < 2.4) {
            const a = clamp(off, -TURN * push * h, TURN * push * h), c = Math.cos(a), s = Math.sin(a)
            vel = v(run.x * c + run.z * s, vel.y, run.z * c - run.x * s)
          }
        }
        if (dot(vel, steer) / push < AIR_LIMIT) vel = mad(vel, steer, AIR_ACCEL * h)
      }
    }
    vel = mad(vel, v(0, -1, 0), GRAVITY * h)
    vel = mul(vel, 1 - DRAG * len(vel) * h)
    let p = mad(this.position, vel, h)

    const rope = this.rope
    if (rope) {
      rope.time += h
      const d = dist(p, rope.anchor), n = mul(sub(p, rope.anchor), 1 / d)
      const reel = len(vel) > REEL_LIMIT ? 0 : rope.length > LONG ? WINCH : rope.length > Math.max(SHORTEST, Math.min(LONG, rope.full) * REEL_TO) ? REEL : 0
      rope.length -= reel * h
      // slack is taken up at once: flying towards the point shortens the rope
      if (d < rope.length) rope.length = Math.max(d, Math.min(rope.length, SHORTEST))
      if (d > rope.length) {
        const out = dot(vel, n) + reel
        if (out > 0) {
          const before = len(vel)
          vel = mad(vel, n, -out)
          if (!rope.tight) {
            // the first pull turns the fall into the swing instead of swallowing it
            const now = len(vel)
            if (now > 3 && now < before * KEEP) vel = mul(vel, (before * KEEP) / now)
            rope.tight = true
          }
        }
        p = mad(rope.anchor, n, Math.max(rope.length, d - 12 * h))
      }
      if (n.y > 0.1) { this.position = p; this.velocity = vel; this.release(); vel = this.velocity }
    }

    this.collide(p, vel)
  }

  private collide(p: V, vel: V) {
    const was = this.grounded
    this.grounded = false
    for (const { min, max } of this.world.near(p, 1)) {
      const gaps = {
        left: p.x + HALF.x - min.x, right: max.x - (p.x - HALF.x), back: p.z + HALF.z - min.z, front: max.z - (p.z - HALF.z),
        top: max.y - (p.y - HALF.y), under: p.y + HALF.y - min.y
      }
      const side = Math.min(gaps.left, gaps.right, gaps.back, gaps.front)
      if (side <= 0 || gaps.top < (was ? -0.02 : 0) || gaps.under <= 0) continue
      const onTop = gaps.top <= Math.max(0.35, side) && vel.y <= 0.01
      const ledge = gaps.top < VAULT && vel.y < 9 && !this.rope
      if (onTop || ledge) {
        if (!onTop) this.events.push({ kind: 'vault' })
        else if (!was && this.airTime > 0.15) {
          this.events.push({ kind: 'land', strength: clamp(-vel.y / 30, 0, 1) })
          if (!this.rope) this.chain = 0
        }
        p = v(p.x, max.y + HALF.y, p.z)
        vel = v(vel.x, Math.max(0, vel.y), vel.z)
        this.grounded = true
        this.airTime = 0
      } else {
        const normal = side === gaps.left ? v(-1, 0, 0) : side === gaps.right ? v(1, 0, 0) : side === gaps.back ? v(0, 0, -1) : v(0, 0, 1)
        const into = -dot(vel, normal)
        p = mad(p, normal, side)
        if (into > 0) {
          vel = mad(vel, normal, into)
          if (into > 6) this.events.push({ kind: 'hit', strength: clamp(into / 25, 0, 1) })
        }
        this.wall = { normal, time: 0 }
      }
    }
    if (p.y < HALF.y + 0.3) {
      p = v(p.x, HALF.y + 0.3, p.z)
      vel = v(0, 0, 0)
      this.events.push({ kind: 'street' })
    }
    this.position = p
    this.velocity = vel
  }
}
