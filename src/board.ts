// The leaderboard, on the start roof.
import { engine, Entity, Material, MeshRenderer, TextAlignMode, TextShape, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion } from '@dcl/sdk/math'
import { board } from './room'
import { lapTime } from './sim/race'
import { V, v } from './sim/vec'
import { clock } from './ui'

const ROWS = 10
const columns = {} as Record<'name' | 'missed' | 'falls' | 'time', Entity>

export function initBoard() {
  const root = engine.addEntity()
  Transform.create(root, { position: v(28.6, 50, 38.5), rotation: Quaternion.fromEulerDegrees(0, -42, 0), scale: v(0.68, 0.68, 0.68) })
  const panel = engine.addEntity()
  Transform.create(panel, { parent: root, position: v(0, 0, 0.1), scale: v(13, 10, 0.15) })
  MeshRenderer.setBox(panel)
  Material.setPbrMaterial(panel, { albedoColor: Color4.fromHexString('#101a33ff'), roughness: 0.8, metallic: 0 })
  const edge = (position: V, scale: V, hue: string) => {
    const entity = engine.addEntity()
    Transform.create(entity, { parent: root, position, scale })
    MeshRenderer.setBox(entity)
    const c = Color3.fromHexString(hue)
    Material.setPbrMaterial(entity, { albedoColor: Color4.create(c.r * 0.2, c.g * 0.2, c.b * 0.2, 1), emissiveColor: c, emissiveIntensity: 0.8 })
  }
  for (const side of [-1, 1]) {
    edge(v(side * 6.6, 0, 0), v(0.14, 10.3, 0.2), '#ff2d95')
    edge(v(0, side * 5.1, 0), v(13.3, 0.14, 0.2), '#ff2d95')
  }
  edge(v(0, 3.35, 0), v(12.2, 0.05, 0.06), '#00e5ff')
  const text = (x: number, y: number, align: TextAlignMode, value: string, fontSize: number, color: Color4) => {
    const entity = engine.addEntity()
    Transform.create(entity, { parent: root, position: v(x, y, -0.05) })
    TextShape.create(entity, { text: value, fontSize, textAlign: align, textColor: color, lineSpacing: 0 })
    return entity
  }
  text(0, 4.1, TextAlignMode.TAM_MIDDLE_CENTER, 'BEST LAPS', 8, Color4.fromHexString('#ffd23dff'))
  const column = (name: keyof typeof columns, x: number, align: TextAlignMode) => {
    text(x, 3.15, align, name, 4, Color4.fromHexString('#8fa3ccff'))
    columns[name] = text(x, 2.5, align, '', 5, Color4.White())
  }
  column('name', -6, TextAlignMode.TAM_TOP_LEFT)
  column('missed', 1.7, TextAlignMode.TAM_TOP_RIGHT)
  column('falls', 3.7, TextAlignMode.TAM_TOP_RIGHT)
  column('time', 6, TextAlignMode.TAM_TOP_RIGHT)
  updateBoard()
}

export function updateBoard() {
  const rows = board.entries.slice(0, ROWS)
  const fill = (name: keyof typeof columns, lines: (string | number)[]) => { TextShape.getMutable(columns[name]).text = lines.join('\n') }
  fill('name', !board.online ? ['connecting...']
    : rows.length === 0 ? ['Nobody yet. Be the first!']
    : rows.map((e, i) => `${i + 1}  ${e.name.slice(0, 15)}`))
  fill('missed', rows.map((e) => e.misses))
  fill('falls', rows.map((e) => e.falls))
  fill('time', rows.map((e) => clock(lapTime(e))))
}
