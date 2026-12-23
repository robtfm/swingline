// Pictures drawn in code.
import { PNG } from 'pngjs'
import { hash } from '../src/sim/city'

const mod = (a: number, n: number) => ((a % n) + n) % n
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const neon = (d: number, half: number, halo = 0.35) => {
  const edge = clamp01((half * 1.6 - Math.abs(d)) / (half * 0.6))
  return Math.max(edge, halo * Math.exp(-Math.abs(d) / (half * 4)))
}
const grid = (x: number, step: number) => Math.abs(mod(x + step / 2, step) - step / 2)
export function png(width: number, height: number, at: (x: number, y: number) => number[]): Buffer {
  const image = new PNG({ width, height })
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const [r, g, b, a = 1] = at((i + 0.5) / width, (j + 0.5) / height)
    image.data.set([r, g, b, a].map((c) => Math.round(clamp01(c) * 255)), (j * width + i) * 4)
  }
  return PNG.sync.write(image)
}
export const windows = (seed: number, one: number[], two: number[]) => png(512, 512, (x, y) => {
  const n = 16, [i, j] = [Math.floor(x * n), Math.floor(y * n)], [u, w] = [x * n - i, y * n - j]
  const h = hash(i, j, seed), row = hash(0, j, seed + 5) > 0.82
  if (u < 0.18 || u > 0.82 || w < 0.25 || w > 0.8 || (h < 0.62 && !row)) return [0.01, 0.012, 0.03]
  const pick = hash(i, j, seed + 1), power = 0.35 + 0.65 * hash(i, j, seed + 2)
  return (row ? one : pick < 0.5 ? one : pick < 0.8 ? two : [1, 0.75, 0.45]).map((c) => c * power)
})
export const streets = () => png(512, 512, (x, y) => {
  const big = Math.max(neon(grid(x, 1), 0.012, 0.5), neon(grid(y, 1), 0.012, 0.5))
  const small = 0.22 * Math.max(neon(grid(x, 0.25), 0.004, 0.2), neon(grid(y, 0.25), 0.004, 0.2))
  return [Math.max(big * 0.95, small * 0.3) + 0.012, small * 0.8 + big * 0.12 + 0.012, Math.max(big * 0.85, small) + 0.04]
})
