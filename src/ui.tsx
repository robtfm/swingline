import ReactEcs, { Label, ReactEcsRenderer, UiEntity, UiTransformProps } from '@dcl/sdk/react-ecs'
import { Color3, Color4 } from '@dcl/sdk/math'
import { run } from './run'
import { board } from './room'
import { lapTime, MISS_SECONDS } from './sim/race'
import { SWEET } from './sim/swinger'
import { clamp } from './sim/vec'

const hex = (hue: string, a = 1) => { const c = Color3.fromHexString(hue); return Color4.create(c.r, c.g, c.b, a) }
const INK = Color4.create(0.02, 0.025, 0.08, 0.78)
const WHITE = Color4.create(0.92, 0.95, 1, 1)
const FAINT = Color4.create(0.6, 0.68, 0.9, 0.85)
const CYAN = '#00e5ff', PINK = '#ff2d95', GOLD = '#ffd23d', RED = '#ff4a5e', GREEN = '#22ff9d'

export const clock = (t: number) => {
  const tenths = Math.floor(t * 10)
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, '0')}.${tenths % 10}`
}

/** A dark panel with a neon edge. */
const Panel = (props: { hue: string; transform: UiTransformProps; children?: ReactEcs.JSX.ReactNode; key?: string }) => (
  <UiEntity
    uiTransform={{ borderRadius: 14, borderWidth: 2, borderColor: hex(props.hue, 0.75), flexDirection: 'column', alignItems: 'center', ...props.transform }}
    uiBackground={{ color: INK }}
  >
    {props.children}
  </UiEntity>
)
const Text = (props: { value: string; size: number; color?: Color4; width?: number; align?: 'middle-left' | 'middle-center' | 'middle-right'; mono?: boolean; key?: string }) => (
  <Label
    value={props.value} fontSize={props.size} color={props.color ?? WHITE} textAlign={props.align ?? 'middle-center'} font={props.mono ? 'monospace' : 'sans-serif'}
    uiTransform={{ height: Math.round(props.size * 1.3), ...(props.width ? { width: props.width } : {}) }}
  />
)

// ---------------------------------------------------------------- the whole screen: speed lines and flashes
let frame = 0
const Overlay = () => {
  frame++
  const rush = clamp((run.speed - 20) / 16, 0, 1)
  const { hue, power } = run.flash
  const full: UiTransformProps = { positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }
  return (
    <UiEntity uiTransform={full}>
      {/* the edges are always a little darker, and take the colour of a flash */}
      <UiEntity uiTransform={full} uiBackground={{ textureMode: 'stretch', texture: { src: 'assets/ui/vignette.png' }, color: power > 0.02 ? hex(hue, Math.min(0.8, power)) : Color4.create(0.01, 0, 0.05, 0.55) }} />
      <UiEntity uiTransform={{ ...full, display: rush > 0.03 ? 'flex' : 'none' }} uiBackground={{ textureMode: 'stretch', texture: { src: `assets/ui/speed${(frame >> 2) % 3}.png` }, color: Color4.create(0.8, 0.93, 1, rush * 0.42) }} />
    </UiEntity>
  )
}

// ---------------------------------------------------------------- top: the lap
const Chip = (props: { value: string; hue: string; since: number; key?: string }) => {
  const jump = clamp(1 - props.since / 0.3, 0, 1)
  return (
    <UiEntity
      uiTransform={{ height: 28, padding: { left: 12, right: 12 }, margin: { left: 5, right: 5 }, borderRadius: 14, borderWidth: 1 + jump, borderColor: hex(props.hue, 0.5 + 0.5 * jump), alignItems: 'center', justifyContent: 'center' }}
      uiBackground={{ color: hex(props.hue, 0.1 + 0.45 * jump) }}
    >
      <Text value={props.value} size={Math.round(15 + 4 * jump)} color={hex(props.hue)} />
    </UiEntity>
  )
}
export type GateLook = { hue: string; name: string }
const Top = (gates: GateLook[]) => (
  <Panel hue={gates[run.gate].hue} transform={{ positionType: 'absolute', position: { top: 14, left: 64 }, padding: { left: 22, right: 22, top: 4, bottom: 10 } }}>
    <Text value={run.demo ? 'DEMO' : clock(run.time)} size={44} mono color={run.running ? WHITE : FAINT} width={260} />
    <UiEntity uiTransform={{ flexDirection: 'row', margin: { top: 2, bottom: 8 } }}>
      <Chip value={run.best === undefined ? 'no best yet' : `best ${clock(run.best)}`} hue={run.best === undefined ? '#8fa3cc' : GREEN} since={9} />
      <Chip value={`${run.misses} missed  +${run.misses * MISS_SECONDS}s`} hue={run.misses ? RED : '#8fa3cc'} since={run.sinceMiss} />
    </UiEntity>
    <UiEntity uiTransform={{ flexDirection: 'row' }}>
      {gates.map(({ hue }, i) => (
        <UiEntity
          key={String(i)} uiTransform={{ width: i === run.gate ? 18 : 9, height: 6, margin: { left: 1, right: 1 }, borderRadius: 3 }}
          uiBackground={{ color: run.running && (i < run.gate || run.gate === 0) ? hex(hue, 0.6) : i === run.gate ? hex(hue) : Color4.create(1, 1, 1, 0.12) }}
        />
      ))}
    </UiEntity>
    <Text value={gates[run.gate].name.toUpperCase()} size={14} color={hex(gates[run.gate].hue)} />
  </Panel>
)

// ---------------------------------------------------------------- the swing: let go while the mark is in the gold
const HALF_WIDTH = 150, HALF_ANGLE = 90
const at = (angle: number) => Math.round(HALF_WIDTH + (clamp(angle, -HALF_ANGLE, HALF_ANGLE) / HALF_ANGLE) * HALF_WIDTH)
const Swing = () => {
  const angle = run.swing!
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 118 }, width: '100%', alignItems: 'center', flexDirection: 'column' }}>
      <UiEntity uiTransform={{ width: 2 * HALF_WIDTH, height: 16, borderRadius: 8 }} uiBackground={{ color: INK }}>
        <UiEntity uiTransform={{ positionType: 'absolute', position: { left: at(SWEET[0]), top: 0 }, width: at(SWEET[1]) - at(SWEET[0]), height: 16, borderRadius: 4 }} uiBackground={{ color: hex(GOLD, run.sweet ? 1 : 0.35) }} />
        <UiEntity uiTransform={{ positionType: 'absolute', position: { left: at(angle) - 4, top: -5 }, width: 8, height: 26, borderRadius: 4 }} uiBackground={{ color: WHITE }} />
      </UiEntity>
    </UiEntity>
  )
}
/** Says what to press until it has been done a few times. */
const hint = () => {
  if (run.demo) return ['Any key to play', CYAN]
  if (!run.running && run.grounded && run.grabs === 0) return ['Look around with the mouse. Run off the roof along the arrows', CYAN]
  if (run.swing !== undefined) return run.perfects < 4 ? (run.sweet ? ['LET GO!', GOLD] : ['Hold on...  let go in the gold', CYAN]) : null
  if (!run.running && run.grounded && run.last) return ['Through the first ring to start the next lap', CYAN]
  if (run.running && run.grounded && !run.target) return ['No grapple point in sight. F takes you back to the last gate', CYAN]
  if (!run.grounded && run.grabs < 5) return run.target ? ['HOLD SPACE to swing', GOLD] : ['Look to a grapple point', CYAN]
  return null
}
const Hint = () => {
  const h = hint()
  if (!h) return null
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 150 }, width: '100%', alignItems: 'center', flexDirection: 'column' }}>
      <UiEntity uiTransform={{ padding: { left: 18, right: 18, top: 4, bottom: 4 }, borderRadius: 10 }} uiBackground={{ color: INK }}>
        <Text value={h[0]} size={26} color={hex(h[1])} />
      </UiEntity>
    </UiEntity>
  )
}

// ---------------------------------------------------------------- bottom right: speed
const NOTCHES = 18
const Speed = () => {
  const kmh = Math.round(run.speed * 3.6), lit = Math.round(clamp(run.speed / 38, 0, 1) * NOTCHES)
  const hue = run.chain ? GOLD : CYAN
  return (
    <Panel hue={hue} transform={{ positionType: 'absolute', position: { right: 20, bottom: 52 }, padding: { left: 14, right: 14, top: 4, bottom: 10 } }}>
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <Text value={String(kmh)} size={42} mono width={100} align="middle-right" color={WHITE} />
        <Text value="km/h" size={15} color={FAINT} width={48} />
      </UiEntity>
      {run.chain > 1 && <Chip value={`perfect x${run.chain}`} hue={GOLD} since={run.sincePerfect} />}
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'flex-end', height: 24 }}>
        {Array.from({ length: NOTCHES }, (_, i) => (
          <UiEntity
            key={String(i)} uiTransform={{ width: 6, height: 7 + i, margin: { right: 2 }, borderRadius: 2 }}
            uiBackground={{ color: i < lit ? hex(i < 9 ? CYAN : i < 14 ? '#b45cff' : PINK) : Color4.create(1, 1, 1, 0.1) }}
          />
        ))}
      </UiEntity>
    </Panel>
  )
}

// ---------------------------------------------------------------- middle: big words
const Splash = () => {
  const s = run.splash!
  const come = clamp(s.time / 0.14, 0, 1), go = clamp((s.length - s.time) / 0.35, 0, 1), a = come * go
  const wide = 420 * come * (0.4 + 0.6 * go)
  const bar = <UiEntity uiTransform={{ width: Math.round(wide), height: 3, borderRadius: 2 }} uiBackground={{ color: hex(s.hue, a) }} />
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: '27%' }, width: '100%', flexDirection: 'column', alignItems: 'center' }}>
      <UiEntity uiTransform={{ flexDirection: 'column', alignItems: 'center', padding: { left: 40, right: 40 } }} uiBackground={{ color: Color4.create(0.02, 0.02, 0.08, 0.55 * a) }}>
        {bar}
        <Text value={s.title} size={Math.round(54 + 26 * (1 - come))} color={hex(s.hue, a)} />
        {s.sub !== '' && <Text value={s.sub} size={20} color={Color4.create(1, 1, 1, 0.9 * a)} />}
        {bar}
      </UiEntity>
    </UiEntity>
  )
}

// ---------------------------------------------------------------- all of it
const Last = () => {
  const l = run.last!
  return (
    <Panel hue={l.record ? GOLD : CYAN} transform={{ positionType: 'absolute', position: { top: 110, right: 20 }, padding: { left: 18, right: 18, top: 6, bottom: 10 } }}>
      <Text value={l.record ? 'BEST LAP' : 'last lap'} size={16} color={hex(l.record ? GOLD : CYAN)} />
      <Text value={clock(l.time)} size={34} mono width={150} />
      <Text value={`${l.misses} missed, ${l.falls} falls`} size={14} color={FAINT} />
      <Text value={l.place} size={14} color={WHITE} />
      {board.entries.slice(0, 5).map((e, i) => (
        <UiEntity key={e.address} uiTransform={{ flexDirection: 'row', width: 250, margin: { top: i ? 0 : 6 } }}>
          <Text value={String(i + 1)} size={15} color={hex(i ? CYAN : GOLD)} width={22} align="middle-left" />
          <Text value={e.name.slice(0, 14)} size={15} width={138} align="middle-left" />
          <Text value={clock(lapTime(e))} size={15} width={90} align="middle-right" mono />
        </UiEntity>
      ))}
    </Panel>
  )
}
export function initUi(gates: GateLook[]) {
  ReactEcsRenderer.setUiRenderer(() => (
    <UiEntity uiTransform={{ width: '100%', height: '100%', positionType: 'absolute', flexDirection: 'column', alignItems: 'center' }}>
      <Overlay />
      {Top(gates)}
      {run.last && <Last />}
      {run.swing !== undefined && <Swing />}
      <Hint />
      <Speed />
      {run.splash && <Splash />}
      {run.unsupported && (
        <UiEntity uiTransform={{ margin: { top: 60 }, padding: 16, borderRadius: 12 }} uiBackground={{ color: INK }}>
          <Text value="This Explorer does not let a scene drive the avatar (AvatarMovement), so the game cannot run here." size={20} />
        </UiEntity>
      )}
      <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 14 }, padding: { left: 14, right: 14, top: 4, bottom: 4 }, borderRadius: 10 }} uiBackground={{ color: INK }}>
        <Text value={`WASD steer    SPACE hold to swing, let go to fly    F back to the last gate    1 restart    2 demo    3 music`} size={14} color={FAINT} />
      </UiEntity>
    </UiEntity>
  ), { virtualWidth: 1600, virtualHeight: 900 })
}
