// Plays the race without a client: npm run bot. Prints each lap, and a check that the rope neither makes nor eats energy.
import { buildCity, SECTIONS, SIZE, World } from '../src/sim/city'
import { Swinger } from '../src/sim/swinger'
import { Pilot, Skill } from '../src/sim/pilot'
import { lapTime, Race } from '../src/sim/race'
import { len, v } from '../src/sim/vec'

const city = buildCity(), world = new World(city.boxes)
console.log(city.gates.map((g, i) => `${i}:${SECTIONS[g.section].name.replace('The ', '')}`).join(' '))
console.log(`line ${city.length} m, ${city.anchors.length} grapple points, ${city.gates.length} gates, ${city.boxes.length} boxes`)

export function play(skill: Skill, laps: number, dt = 1 / 60, log = false) {
  const body = new Swinger(city, world), race = new Race(city, body)
  let t = 0, seed = 7, low = 1e9
  const pilot = new Pilot(city, body, race, skill, () => (seed = (seed * 48271) % 2147483647) / 2147483647)
  const done: string[] = [], counts: Record<string, number> = {}, where: string[] = []
  const missed = new Map<number, number>()
  let fast = 0, sum = 0, ticks = 0, laid = 0, falls = 0
  while (t < 150 * laps && laid < laps) {
    t += dt
    body.advance(dt, pilot.play(dt))
    race.update(dt)
    low = Math.min(low, body.position.y)
    const s = len(body.velocity)
    fast = Math.max(fast, s); sum += s; ticks++
    for (const e of body.events.splice(0)) {
      counts[e.kind] = (counts[e.kind] ?? 0) + 1
      if (log && (e.kind === 'hit' || e.kind === 'land' || e.kind === 'street')) where.push(`${e.kind}@g${race.next} ${Object.values(body.position).map(Math.round)}`)
      if (e.kind === 'street') { race.fell(); falls++; if (!race.throwIn()) race.restart() }
    }
    const { x, y, z } = body.position
    if (x < 1 || z < 1 || x > SIZE - 1 || z > SIZE - 1 || y > 150) { counts.out = (counts.out ?? 0) + 1; race.fell(); falls++; if (!race.throwIn()) race.restart() }
    for (const e of race.events.splice(0)) {
      if (e.kind === 'miss') { const g = (race.next + city.gates.length - 1) % city.gates.length; missed.set(g, (missed.get(g) ?? 0) + 1) }
      if (e.kind === 'lap') { laid++; done.push(`${lapTime(e).toFixed(1)}s(${e.misses}m ${e.falls}f)`) }
    }
  }
  return { missed, done, falls, counts, fast, mean: sum / ticks, low, where, next: race.next, body }
}

// a pendulum with nothing but gravity, one rope of fixed length
{
  const body = new Swinger({ ...city, anchors: [v(96, 130, 96)] }, new World([]))
  body.place(v(96, 125, 78))
  body.velocity = v(0, 0, 0)
  body.advance(1 / 60, { steer: v(0, 0, 0), hold: true, view: v(0, 0, 1) })
  let high = 0
  for (let i = 0; i < 600; i++) { body.advance(1 / 60, { steer: v(0, 0, 0), hold: true, view: v(0, 0, 1) }); if (body.rope && i > 60) high = Math.max(high, body.position.y) }
  console.log(`pendulum let go at 125.0 m, later as high as ${high.toFixed(1)} m (reels in, and air slows it)`)
}
const log = process.argv.includes('--log')
for (const [aim, slack, sloppy] of [[24, 0.3, 8], [45, 0.1, 0], [45, 0.35, 0], [35, 0.2, 10], [55, 0.2, 10], [45, 0.3, 40], [20, 0.3, 20], [65, 0.1, 10], [40, 0.7, 80], [30, 1, 60]]) {
  const r = play({ aim, slack, sloppy }, 3, 1 / 60, log)
  console.log(`let go ${aim}±${sloppy / 2}° wait ${slack}s:`, r.done.join(' ') || `NO LAP, stuck at gate ${r.next}`, `| falls ${r.falls} mean ${r.mean.toFixed(1)} top ${r.fast.toFixed(1)} m/s low ${r.low.toFixed(0)} m`, JSON.stringify(r.counts), log ? r.where.join(' ; ') : '', 'missed', [...r.missed].map(([g, n]) => `${g}x${n}`).join(' '))
}
for (const fps of [30, 144]) console.log(`${fps} fps:`, play({ aim: 24, slack: 0.3, sloppy: 8 }, 2, 1 / fps).done.join(' '))
