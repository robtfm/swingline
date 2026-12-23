// What the HUD shows. index.ts moves it on.
export type Splash = { title: string; sub: string; hue: string; time: number; length: number }
export const run = {
  time: 0,
  running: false,
  gate: 0,
  misses: 0,
  falls: 0,
  chain: 0,
  speed: 0,
  /** degrees the rope is over, or undefined off the rope */
  swing: undefined as number | undefined,
  sweet: false,
  /** a rope would find something to hold now */
  target: false,
  grounded: true,
  /** grapples so far: the hints stop when they have been learnt */
  grabs: 0,
  perfects: 0,
  last: undefined as { time: number; misses: number; falls: number; record: boolean; place: string } | undefined,
  best: undefined as number | undefined,
  music: true,
  demo: false,
  /** the client does not run AvatarMovement */
  unsupported: false,
  splash: undefined as Splash | undefined,
  flash: { hue: '#ffffff', power: 0 },
  sincePerfect: 9,
  sinceMiss: 9
}
export function splash(title: string, sub = '', hue = '#00e5ff', length = 1.4) {
  run.splash = { title, sub, hue, time: 0, length }
}
export function flash(hue: string, power: number) {
  if (power >= run.flash.power) run.flash = { hue, power }
}
export function tickHud(dt: number) {
  run.sincePerfect += dt
  run.sinceMiss += dt
  run.flash.power *= Math.exp(-3.5 * dt)
  if (run.splash && (run.splash.time += dt) > run.splash.length) run.splash = undefined
}
