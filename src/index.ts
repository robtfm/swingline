import { engine, InputAction, inputSystem, PointerEventType } from '@dcl/sdk/ecs'
import { avatarPlaced, followBody, initAvatar, movementTime, placeAvatar, somersault } from './avatar'
import { initBoard, updateBoard } from './board'
import { viewDirection, viewYaw } from './camera'
import * as fx from './fx'
import { initProps, kickGate, pulseAnchor, updateProps } from './props'
import { initBoardLink, reportLap, reportRope, reportStart, serve } from './room'
import { initRopes } from './ropes'
import { flash, run, splash, tickHud } from './run'
import { buildCity, SECTIONS, SIZE, World } from './sim/city'
import { Pilot } from './sim/pilot'
import { lapTime, MISS_SECONDS, Race } from './sim/race'
import { Swinger } from './sim/swinger'
import { add, cross, len, mul, UP, V, yawDir } from './sim/vec'
import { initSound, play, toggleMusic, windSound } from './sound'
import { clock, initUi } from './ui'
import { isServer } from '@dcl/sdk/network'

const CHAIN_NOTES = [0, 2, 4, 7, 9, 12, 14, 16] // semitones up, so a chain climbs a scale
const CEILING = 150 // m, just under the top of the scene
const UNSUPPORTED_AFTER = 5 // s with no AvatarMovementInfo

const city = buildCity()
const world = new World(city.boxes)
const body = new Swinger(city, world)
const race = new Race(city, body)
const pilot = new Pilot(city, body, race)
let waited = 0
let lastTick = Date.now()
let section = 0

export function main() {
  if (isServer()) {
    void serve(city.gates.length)
    return
  }
  initProps(city)
  initAvatar()
  initSound()
  fx.initFx()
  initUi(city.gates.map((g) => ({ hue: g.hue, name: SECTIONS[g.section].name })))
  initBoard()
  initBoardLink(updateBoard, showRank)
  initRopes(city.anchors)
  restart()
  engine.addSystem(update)
}

const hueNow = () => city.gates[race.next].hue

function restart() {
  letGo()
  race.restart()
  section = 0
  placeAvatar(body.position, city.spawnYaw)
  splash('SWINGLINE', 'hold to swing, let go to fly', '#ff2d95', 3.5)
}

/** The others are to stop drawing a rope that ends without being let go of. */
const letGo = () => { if (body.rope) reportRope(-1) }

/** Back in through the last gate, already moving. */
function fall() {
  play('fall', 0.7)
  flash('#ff2040', 0.7)
  letGo()
  race.fell()
  const back = race.throwIn()
  if (!back) return restart()
  placeAvatar(back.p, back.yaw)
  fx.respawned(back.p, hueNow())
}

const pressed = (action: InputAction) => inputSystem.isTriggered(action, PointerEventType.PET_DOWN)
const down = (action: InputAction) => inputSystem.isPressed(action)

function readSteer(): V {
  const forward = yawDir(viewYaw()), right = cross(UP, forward)
  const steer = add(
    mul(forward, Number(down(InputAction.IA_FORWARD)) - Number(down(InputAction.IA_BACKWARD))),
    mul(right, Number(down(InputAction.IA_RIGHT)) - Number(down(InputAction.IA_LEFT)))
  )
  return len(steer) > 1 ? mul(steer, 1 / len(steer)) : steer
}

function setDemo(on: boolean) {
  run.demo = on
  restart()
}

function update(dt: number) {
  tickHud(dt)
  const time = movementTime()
  if (!time) {
    waited += dt
    run.unsupported = waited > UNSUPPORTED_AFTER
    return
  }
  run.unsupported = false

  // real time, not the simulation's: that one stops while the tab is hidden, and the server times the lap too
  const now = Date.now(), passed = (now - lastTick) / 1000
  lastTick = now

  if (pressed(InputAction.IA_ACTION_3)) setDemo(false)
  if (pressed(InputAction.IA_ACTION_4)) setDemo(!run.demo)
  if (pressed(InputAction.IA_ACTION_5)) toggleMusic()

  if (!avatarPlaced(dt)) {
    race.wait(passed)
    updateProps(city, body, race.next, dt)
    fx.updateFx(body, hueNow(), dt)
    return
  }

  const keys = { steer: readSteer(), hold: down(InputAction.IA_JUMP) || down(InputAction.IA_POINTER), view: viewDirection() }
  if (run.demo && (keys.hold || len(keys.steer) > 0)) return setDemo(false)
  if (!run.demo && pressed(InputAction.IA_SECONDARY)) return fall()

  const input = run.demo ? pilot.play(time.advance) : keys
  if (time.advance > 0) body.advance(time.advance, input)
  race.update(passed)
  followBody(body, time.advance, time.step, input.steer)
  updateProps(city, body, race.next, time.advance)
  fx.updateFx(body, hueNow(), time.advance)
  windSound(len(body.velocity), time.advance)

  run.speed = len(body.velocity)
  run.swing = body.rope ? body.swing() : undefined
  run.sweet = body.sweet()
  run.target = body.target >= 0
  run.grounded = body.grounded
  run.chain = body.chain
  run.time = race.time
  run.running = race.running
  run.gate = race.next
  run.misses = race.misses
  run.falls = race.falls
  if (bodyEvents()) return
  raceEvents()
  const { x, y, z } = body.position
  if (x < 1 || z < 1 || x > SIZE - 1 || z > SIZE - 1 || y > CEILING) {
    splash('OUT OF THE CITY', '', '#ff4a5e', 1.2)
    fall()
  }
}

/** True when the player hit the street, and was put back. */
function bodyEvents(): boolean {
  for (const e of body.events.splice(0)) {
    if (e.kind === 'grab') {
      play('grab', 0.7, 0.95 + 0.1 * Math.random())
      pulseAnchor(body.rope!.index)
      fx.grabbed(body.rope!.anchor)
      reportRope(body.rope!.index)
      if (!run.demo) run.grabs++
    } else if (e.kind === 'release') {
      play('release', 0.5)
      reportRope(-1)
    } else if (e.kind === 'perfect') {
      reportRope(-1)
      play('perfect', 0.6, 2 ** (CHAIN_NOTES[Math.min(body.chain, CHAIN_NOTES.length) - 1] / 12))
      fx.letGoWell(body, body.chain)
      somersault()
      run.sincePerfect = 0
      if (!run.demo) run.perfects++
    } else if (e.kind === 'jump' || e.kind === 'wall-jump') play('jump', 0.6)
    else if (e.kind === 'land') {
      play('hit', 0.3 + 0.7 * e.strength, 1.2)
      fx.landed(body, e.strength)
    } else if (e.kind === 'hit') {
      play('hit', 0.4 + 0.6 * e.strength)
      fx.struck(body, e.strength)
    } else if (e.kind === 'street') {
      body.events.length = 0
      fall()
      return true
    }
  }
  return false
}

function raceEvents() {
  const passed = (race.next + city.gates.length - 1) % city.gates.length
  for (const e of race.events.splice(0)) {
    if (e.kind === 'start') {
      splash('GO!', '', '#22ff9d', 1)
      if (!run.demo) reportStart()
    }
    if (e.kind === 'gate') {
      const { p, hue } = city.gates[passed]
      kickGate(passed)
      fx.gatePassed(p)
      flash(hue, 0.4)
      play('checkpoint', 0.45)
    } else if (e.kind === 'miss') {
      play('miss', 0.8)
      run.sinceMiss = 0
      splash('MISSED', `+${MISS_SECONDS}s`, '#ff4a5e', 0.9)
    }
    const entered = city.gates[race.next].section
    if (race.running && race.next > 1 && entered !== section) splash(SECTIONS[entered].name.toUpperCase(), '', SECTIONS[entered].hue)
    section = entered
    if (e.kind === 'lap') {
      const time = lapTime(e), record = !run.demo && (run.best === undefined || time < run.best)
      if (record) run.best = time
      run.last = { time, misses: e.misses, falls: e.falls, record, place: run.demo ? 'demo, not counted' : reportLap(e) ? 'saving...' : 'leaderboard offline, not saved' }
      play('goal', 0.6)
      splash(clock(time), record ? 'BEST LAP' : `best ${run.best === undefined ? '-' : clock(run.best)}`, record ? '#ffd23d' : '#00e5ff', 2.2)
    }
  }
}

/** The server's answer to a lap. */
function showRank(rank: number, record: boolean) {
  if (!run.last) return
  run.last.place = rank === 0 ? 'not counted: the server timed it differently' : record ? `number ${rank} on the board` : `your best is still number ${rank}`
}
