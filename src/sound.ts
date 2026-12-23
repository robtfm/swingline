import { AssetLoad, AudioSource, engine, Entity, Transform } from '@dcl/sdk/ecs'
import { clamp } from './sim/vec'
import { run } from './run'

const NAMES = ['grab', 'release', 'perfect', 'miss', 'hit', 'jump', 'checkpoint', 'fall', 'goal'] as const
type Name = (typeof NAMES)[number]
const VOICES = 3 // of each sound, so that one does not cut off the one before it
const MUSIC_VOLUME = 0.3
const LOOPS = { wind: 'assets/sounds/wind.wav', music: 'assets/sounds/music.wav' }
const url = (name: Name) => `assets/sounds/${name}.mp3`
const players = {} as Record<Name, Entity[]>
const loops = {} as Record<keyof typeof LOOPS, Entity>
let wind = 0

export function initSound() {
  AssetLoad.create(engine.addEntity(), { assets: [...NAMES.map(url), ...Object.values(LOOPS)] })
  const speaker = () => {
    const entity = engine.addEntity()
    Transform.create(entity, { parent: engine.PlayerEntity })
    return entity
  }
  for (const name of NAMES) players[name] = Array.from({ length: VOICES }, speaker)
  for (const name of Object.keys(LOOPS) as (keyof typeof LOOPS)[]) {
    loops[name] = speaker()
    AudioSource.create(loops[name], { audioClipUrl: LOOPS[name], playing: true, loop: true, volume: name === 'music' ? MUSIC_VOLUME : 0, global: true })
  }
}
export function play(name: Name, volume = 1, pitch = 1) {
  const voice = players[name].shift()!
  players[name].push(voice)
  AudioSource.createOrReplace(voice, { audioClipUrl: url(name), playing: true, loop: false, volume, pitch, currentTime: 0, global: true })
}
export function toggleMusic() {
  run.music = !run.music
  AudioSource.getMutable(loops.music).volume = run.music ? MUSIC_VOLUME : 0
}
/** Wind that rises with the speed. Changed only when it can be heard, not every tick. */
export function windSound(speed: number, dt: number) {
  wind += (clamp((speed - 8) / 28, 0, 1) ** 1.2 * 0.85 - wind) * (1 - Math.exp(-5 * dt))
  const now = AudioSource.get(loops.wind), pitch = 0.75 + clamp(speed / 36, 0, 1) * 0.8
  if (Math.abs((now.volume ?? 0) - wind) < 0.01 && Math.abs((now.pitch ?? 1) - pitch) < 0.02) return
  const source = AudioSource.getMutable(loops.wind)
  source.volume = wind
  source.pitch = pitch
}
