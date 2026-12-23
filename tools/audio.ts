// Synthesises the sounds of the rope. The music, the wind and the rest come from Marble Run.
import { execFileSync } from 'child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

const tau = 2 * Math.PI
const tone = (f: number, t: number) => Math.sin(tau * f * t)
// a pitch sweep has to integrate its frequency
const sweep = (from: number, to: number, length: number, t: number) => Math.sin(tau * (from * t + ((to - from) * t * t) / (2 * length)))
let seed = 1
const white = () => (seed = (seed * 48271) % 2147483647) / 1073741823.5 - 1
/** Noise through a one-pole low pass. */
const rumble = (cut: number) => { let low = 0; return () => (low += (white() - low) * cut) }

function writeWav(path: string, rate: number, samples: ArrayLike<number>) {
  const count = samples.length, wav = Buffer.alloc(44 + count * 2)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + count * 2, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36)
  wav.writeUInt32LE(count * 2, 40)
  for (let i = 0; i < count; i++) wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32000), 44 + i * 2)
  writeFileSync(path, wav)
}

export function buildAudio() {
  const scratch = mkdtempSync(join(tmpdir(), 'swingline-'))
  const sound = (name: string, seconds: number, sample: (t: number) => number) => {
    const rate = 44100, file = join(scratch, `${name}.wav`)
    writeWav(file, rate, Float64Array.from({ length: Math.floor(seconds * rate) }, (_, i) => sample(i / rate)))
    execFileSync('lame', ['--quiet', '-b', '96', file, `assets/sounds/${name}.mp3`])
  }
  // the rope goes out: a hiss that climbs, then a snap as it bites
  let n = rumble(0.6)
  sound('grab', 0.32, (t) => (n() * 0.5 * Math.min(1, t / 0.02) + sweep(500, 2600, 0.12, Math.min(t, 0.12)) * 0.25) * Math.exp(-t * 16)
    + (t < 0.09 ? 0 : (tone(196, t) + 0.6 * tone(392, t) + 0.35 * tone(1176, t)) * 0.4 * Math.exp(-(t - 0.09) * 20)))
  n = rumble(0.35)
  sound('release', 0.35, (t) => n() * 1.1 * Math.sin(Math.PI * Math.min(1, t / 0.35)) * Math.exp(-t * 5))
  // a plucked fifth over a whoosh: higher in a chain, by the scene
  n = rumble(0.3)
  sound('perfect', 0.7, (t) => (tone(659.3, t) + 0.5 * tone(1318.5, t) + (t > 0.06 ? 0.9 * tone(987.8, t) + 0.4 * tone(1975.5, t) : 0)) * 0.24 * Math.exp(-t * 6) + n() * 0.6 * Math.sin(Math.PI * Math.min(1, t / 0.5)) * Math.exp(-t * 4))
  sound('miss', 0.4, (t) => (tone(196, t) + 0.5 * tone(185, t) + 0.3 * tone(392, t)) * 0.4 * Math.exp(-t * 8))
  rmSync(scratch, { recursive: true })
}
