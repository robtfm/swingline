// Plays the race by itself: for the demo in the scene, and for tools/bot.ts.
import { City } from './city'
import { Race } from './race'
import { Input, Swinger } from './swinger'
import { clamp, dist, norm, sub, V, v } from './vec'

/** `aim`: degrees past the bottom it lets go at; `slack`: s it waits before the next rope; `sloppy`: how unsure its aim is. */
export type Skill = { aim: number; slack: number; sloppy: number }
export class Pilot {
  private free = 0
  private letGo: number
  constructor(readonly city: City, readonly body: Swinger, readonly race: Race, readonly skill: Skill = { aim: 24, slack: 0.3, sloppy: 8 }, private random = Math.random) {
    this.letGo = skill.aim
  }
  play(dt: number): Input {
    const { city, body, race, skill } = this, { line } = city
    const flat = (a: V) => v(a.x, 0, a.z)
    // it follows the line, 14 m ahead of the nearest point of it on the way to the next gate: the line meets itself
    let near = 0, best = 1e9
    const goal = Math.round(city.gates[race.next].s)
    for (let i = goal - 62; i < goal + 12; i++) {
      const k = (i + line.length) % line.length, d = dist(line[k].p, body.position)
      if (d < best) { best = d; near = k }
    }
    const aim = best < 25 ? line[(near + 14) % line.length].p : city.gates[race.next].p
    const steer = norm(flat(sub(aim, body.position)))
    // above the line it lets go early and flat, and lets itself fall for longer
    const high = body.position.y - line[(near + 10) % line.length].p.y
    let hold: boolean
    if (body.rope) {
      this.free = 0
      hold = !(body.swing() > this.letGo - clamp(high * 2.5, -20, 25) && body.velocity.y > 0) && body.rope.time < 4
    } else {
      this.free += dt
      hold = body.grounded ? race.running || body.position.z > city.start.p.z + 8
        : this.free > skill.slack + clamp(high * 0.06, 0, 0.6) && high < 9 && body.target >= 0 && body.velocity.y < 6
      if (hold && !body.grounded) this.letGo = skill.aim + (this.random() - 0.5) * skill.sloppy
    }
    return { steer, hold, view: norm(body.velocity) }
  }
}
