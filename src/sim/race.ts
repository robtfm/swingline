// The race: the first gate starts the clock, the last one stops it, and the start roof is in between. No SDK import, so the
// bot runs it too.
import { dot, len, mad, sub, V, v } from './vec'
import { City, GATE_RADIUS } from './city'
import { HALF, Swinger } from './swinger'

export const MISS_SECONDS = 2
export type Lap = { clock: number; misses: number; falls: number }
/** The time that counts, in seconds. */
export const lapTime = ({ clock, misses }: Lap) => clock + misses * MISS_SECONDS
export type RaceEvent = { kind: 'start' | 'gate' | 'miss' | 'fall' } | ({ kind: 'lap' } & Lap)

export class Race {
  /** the gate to fly through next */
  next = 0
  /** s in this lap, before the misses count */
  time = 0
  running = false
  misses = 0
  falls = 0
  events: RaceEvent[] = []
  private side = -1
  constructor(readonly city: City, readonly body: Swinger) { this.restart() }

  restart() {
    this.next = this.time = this.misses = this.falls = 0
    this.running = false
    this.side = -1
    this.body.place(mad(this.city.spawn, v(0, 1, 0), HALF.y))
    this.body.goal = this.city.gates[0].p
  }

  /** Throws the player back in through the last gate. */
  throwIn(): { p: V; yaw: number } | null {
    if (!this.running) return null
    const { p, dir } = this.city.gates[(this.next + this.city.gates.length - 1) % this.city.gates.length]
    // gates in the dive point down: thrown in there you fall on
    const flat = Math.hypot(dir.x, dir.z)
    this.body.place(p, v((dir.x / flat) * 15, dir.y < -0.3 ? 0 : 9, (dir.z / flat) * 15))
    this.side = -1
    return { p, yaw: Math.atan2(dir.x, dir.z) }
  }

  /** The clock runs on while the player is being put back. */
  wait(dt: number) { if (this.running) this.time += dt }

  update(dt: number) {
    const { gates } = this.city
    this.wait(dt)
    const gate = gates[this.next], off = sub(this.body.position, gate.p), side = dot(off, gate.dir)
    // near enough to the gate's plane for crossing it to mean this gate, not another street
    if (this.side < 0 && side >= 0 && len(off) < 40) {
      const through = len(mad(off, gate.dir, -side)) < GATE_RADIUS
      if (this.next === 0) {
        this.running = true
        this.time = this.misses = this.falls = 0
        this.events.push({ kind: 'start' })
      }
      if (!through) this.misses++
      this.events.push({ kind: through ? 'gate' : 'miss' })
      if (this.next === gates.length - 1) {
        this.running = false
        this.events.push({ kind: 'lap', clock: this.time, misses: this.misses, falls: this.falls })
      }
      this.next = (this.next + 1) % gates.length
      this.body.goal = gates[this.next].p
      this.side = dot(sub(this.body.position, gates[this.next].p), gates[this.next].dir)
    } else this.side = side
  }
  fell() { this.falls++; this.events.push({ kind: 'fall' }) }
}
