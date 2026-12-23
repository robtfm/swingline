// Makes the avatar's own clips. The scene scrubs Swing by how far over the rope is, and plays the others.
// They use the skeleton in Idle.glb. A pose gives the bones the direction they point in, and plants the feet.
import { readFileSync, writeFileSync } from 'fs'
import { add, dot, len, mad, mul, norm, Q, qAxis, qBetween, qInv, qMul, rotate, sub, V, v } from '../src/sim/vec'

/** In metres and the avatar's own axes: x to its left, y up, z forward, from the ground between its feet. */
type Pose = {
  hips: V
  /** turns the hips, and with them all that has no direction of its own */
  turn: Q
  /** which way each bone points, by its name without Avatar_; a bone left out goes with its parent */
  bones: Record<string, V>
  /** where the ankles are; the knees bend forwards to suit */
  ankles?: { Left: V; Right: V }
}
/** `once`: the last key is the end of the movement, not the start again */
type Clip = { seconds: number; keys: number; once?: boolean; pose: (phase: number) => Pose }
const X = v(1, 0, 0)
/** Up, tipped forwards and to the left by degrees. */
const lean = (forward: number, left = 0): V => {
  const [f, l] = [forward, left].map((a) => (a * Math.PI) / 180)
  return norm(v(Math.sin(l), Math.cos(f) * Math.cos(l), Math.sin(f)))
}
const spine = (a: number, b: number, c: number, neck: number, head: number, left = 0) => ({
  Spine: lean(a, left * 0.4), Spine1: lean(b, left * 0.7), Spine2: lean(c, left), Neck: lean(neck, left * 0.4), Head: lean(head)
})
const wave = (phase: number, times = 1, shift = 0) => Math.sin((phase * times + shift) * 2 * Math.PI)

const both = (left: Record<string, V>, right: Record<string, V>) => Object.fromEntries([
  ...Object.entries(left).map(([bone, d]) => ['Left' + bone, d]), ...Object.entries(right).map(([bone, d]) => ['Right' + bone, d])
])
const mix = (a: V, b: V, t: number) => norm(add(mul(a, 1 - t), mul(b, t)))

const CLIPS: Record<string, Clip> = {
  // hanging by the right hand, the rope straight above it: phase 0 with the legs trailing, 1 with them kicked out in front
  Swing: {
    seconds: 1, keys: 16, once: true,
    pose: (t) => {
      const e = t * t * (3 - 2 * t)
      return {
        hips: v(0.03, 0.98, -0.16 + 0.22 * e), turn: qAxis(X, 0.3 - 0.75 * e),
        bones: {
          ...spine(14 - 34 * e, 8 - 22 * e, 2 - 8 * e, 6 - 2 * e, 4 + 6 * e, -7),
          ...both({
            UpLeg: mix(v(0.08, -0.85, -0.45), v(0.1, -0.12, 0.98), e), Leg: mix(v(0, -0.5, -0.85), v(0.04, -0.42, 0.85), e),
            Foot: mix(v(0, -0.6, -0.6), v(0, 0.2, 0.95), e),
            Arm: mix(v(0.8, -0.35, 0.35), v(0.9, -0.1, -0.4), e), ForeArm: mix(v(0.75, 0.2, 0.55), v(0.85, 0.35, -0.3), e), Hand: v(0.8, 0.4, 0.2)
          }, {
            UpLeg: mix(v(-0.06, -0.96, -0.12), v(-0.08, -0.45, 0.88), e), Leg: mix(v(0, -0.65, -0.75), v(-0.02, -0.8, 0.55), e),
            Foot: mix(v(0, -0.7, -0.5), v(0, -0.2, 0.95), e),
            Arm: v(-0.12, 0.98, 0.1), ForeArm: v(0.16, 0.98, 0.06), Hand: v(0.05, 1, 0)
          })
        }
      }
    }
  },
  // flying fast: chest out, arms swept back, one knee up
  Fly: {
    seconds: 1.2, keys: 24,
    pose: (phase) => {
      const a = wave(phase) * 0.06, b = wave(phase, 2, 0.2) * 0.04
      return {
        hips: v(0, 0.95 + b * 0.3, 0), turn: qAxis(X, 0.35),
        bones: {
          ...spine(24, 18, 10, 0, -8, wave(phase) * 2),
          ...both({
            UpLeg: v(0.1, -0.55 + a, 0.82), Leg: v(0, -0.8, -0.6 + b), Foot: v(0, -0.75, 0.3),
            Arm: v(0.78, -0.25 + a, -0.55), ForeArm: v(0.7, 0.05 + b, -0.7), Hand: v(0.7, 0.2 + b, -0.7)
          }, {
            UpLeg: v(-0.08, -0.93, -0.35 + b), Leg: v(0, -0.75, -0.65 - a), Foot: v(0, -0.6, -0.75),
            Arm: v(-0.78, -0.25 - a, -0.55), ForeArm: v(-0.7, 0.05 - b, -0.7), Hand: v(-0.7, 0.2 - b, -0.7)
          })
        }
      }
    }
  }
}

type Node = { name: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }
type Placed = { rotation: Q; at: V }

export function buildClips(folder: string, only?: string) {
  const file = readFileSync(`${folder}/Idle.glb`), length = file.readUInt32LE(12)
  const json = JSON.parse(file.subarray(20, 20 + length).toString()) as { nodes: Node[] } & Record<string, unknown>
  const { nodes } = json
  const parent = new Map<number, number>()
  nodes.forEach((n, i) => n.children?.forEach((c) => parent.set(c, i)))
  const find = (name: string) => nodes.findIndex((n) => n.name === name)
  const local = (i: number): Q => { const [x, y, z, w] = nodes[i].rotation ?? [0, 0, 0, 1]; return { x, y, z, w } }
  const offset = (i: number) => { const [x, y, z] = nodes[i].translation ?? [0, 0, 0]; return v(x, y, z) }
  const scale = nodes[find('Armature')].scale?.[0] ?? 1, hips = find('Avatar_Hips')
  // how each bone is turned as the skeleton stands
  const stood = (i: number): Q => (parent.has(i) ? qMul(stood(parent.get(i)!), local(i)) : local(i))
  const armature = stood(find('Armature'))
  const point = (q: Q, d: V) => qMul(qBetween(norm(rotate(q, v(0, 1, 0))), norm(d)), q)

  const place = ({ hips: at, turn, bones, ankles }: Pose) => {
    const placed = new Map<number, Placed>([[hips, { rotation: qMul(turn, stood(hips)), at }]])
    const directions = new Map(Object.entries(bones).map(([bone, d]) => [find(`Avatar_${bone}`), d]))
    const walk = (i: number) => {
      const up = placed.get(parent.get(i)!)
      if (up) {
        const from = add(up.at, rotate(up.rotation, mul(offset(i), scale))), d = directions.get(i)
        const side = ankles && (['Left', 'Right'] as const).find((s) => nodes[i].name === `Avatar_${s}UpLeg`)
        if (side) {
          // two bones from the hip to the ankle: the knee is where they meet, on the front
          const [upper, lower] = ['Leg', 'Foot'].map((b) => len(offset(find(`Avatar_${side}${b}`))) * scale)
          const line = sub(ankles[side], from), reach = Math.min(len(line), (upper + lower) * 0.999), along = norm(line)
          const near = (upper * upper - lower * lower + reach * reach) / (2 * reach)
          const front = norm(mad(v(0, 0.2, 1), along, -dot(v(0, 0.2, 1), along)))
          const knee = add(mad(from, along, near), mul(front, Math.sqrt(Math.max(0, upper * upper - near * near))))
          directions.set(i, sub(knee, from))
          directions.set(find(`Avatar_${side}Leg`), sub(ankles[side], knee))
        }
        const want = directions.get(i) ?? d
        // planted feet stay flat, whatever the leg does
        const flat = ankles && /(Foot|ToeBase)$/.test(nodes[i].name)
        placed.set(i, { at: from, rotation: want ? point(stood(i), want) : flat ? stood(i) : qMul(up.rotation, local(i)) })
      }
      nodes[i].children?.forEach(walk)
    }
    walk(hips)
    return placed
  }

  for (const [name, { seconds, keys, once, pose }] of Object.entries(CLIPS)) {
    if (only && only !== name) continue
    const frames = Array.from({ length: keys + 1 }, (_, k) => place(pose((once ? k : k % keys) / keys)))
    const chunks: Buffer[] = [], accessors: object[] = [], bufferViews: object[] = [], samplers: object[] = [], channels: object[] = []
    let bytes = 0
    const put = (data: number[], type: 'SCALAR' | 'VEC3' | 'VEC4', range = false) => {
      const chunk = Buffer.from(new Float32Array(data).buffer)
      bufferViews.push({ buffer: 0, byteOffset: bytes, byteLength: chunk.length })
      chunks.push(chunk)
      bytes += chunk.length
      accessors.push({
        bufferView: bufferViews.length - 1, componentType: 5126, type, count: data.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type],
        ...(range ? { min: [Math.fround(data[0])], max: [Math.fround(data[data.length - 1])] } : {})
      })
      return accessors.length - 1
    }
    const times = put(frames.map((_, k) => (k / keys) * seconds), 'SCALAR', true), ends = put([0, seconds], 'SCALAR', true)
    const channel = (node: number, path: string, values: number[][]) => {
      // a bone that keeps still needs only its two ends
      const still = values.every((x) => x.every((y, i) => Math.abs(y - values[0][i]) < 1e-5))
      const output = put((still ? [values[0], values[0]] : values).flat(), path === 'rotation' ? 'VEC4' : 'VEC3')
      samplers.push({ input: still ? ends : times, output, interpolation: 'LINEAR' })
      channels.push({ sampler: samplers.length - 1, target: { node, path } })
    }
    for (const i of frames[0].keys()) {
      if (!nodes[i].name.startsWith('Avatar_')) continue
      let last: Q | null = null
      channel(i, 'rotation', frames.map((f) => {
        let q = qMul(qInv(i === hips ? armature : f.get(parent.get(i)!)!.rotation), f.get(i)!.rotation)
        // neighbouring keys on the same side, or it would turn back between them
        if (last && last.x * q.x + last.y * q.y + last.z * q.z + last.w * q.w < 0) q = { x: -q.x, y: -q.y, z: -q.z, w: -q.w }
        last = q
        return [q.x, q.y, q.z, q.w]
      }))
      if (i === hips) channel(i, 'translation', frames.map((f) => { const p = mul(rotate(qInv(armature), f.get(i)!.at), 1 / scale); return [p.x, p.y, p.z] }))
    }
    const out = { ...json, animations: [{ name, samplers, channels }], accessors, bufferViews, buffers: [{ byteLength: bytes }] }
    const text = Buffer.from(JSON.stringify(out)), body = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
    const u32 = (...n: number[]) => { const b = Buffer.alloc(n.length * 4); n.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b }
    const to = `${folder}/${name}.glb`
    writeFileSync(to, Buffer.concat([u32(0x46546c67, 2, 28 + body.length + bytes, body.length, 0x4e4f534a), body, u32(bytes, 0x004e4942), ...chunks]))
    console.log(to.padEnd(34), `${channels.length} channels, ${((28 + body.length + bytes) / 1024).toFixed(0)} KB`)
  }
  // where the rope is held, in the avatar's axes
  const hand = place(CLIPS.Swing.pose(0.5)).get(find('Avatar_RightHand'))!.at
  console.log(`swinging hand at x ${hand.x.toFixed(2)} y ${hand.y.toFixed(2)} z ${hand.z.toFixed(2)}`)
}
