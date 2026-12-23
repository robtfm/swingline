// The leaderboard and the ropes of the others. The scene also runs on a server: it times each lap itself, keeps every
// player's best in the scene's storage, and passes on who holds which grapple point. Clients take messages from the server
// only (the SDK drops the rest).
import { Schemas } from '@dcl/sdk/ecs'
import { registerMessages } from '@dcl/sdk/network'
import { getPlayer } from '@dcl/sdk/players'
import { Storage } from '@dcl/sdk/server'
import { Lap, lapTime } from './sim/race'

const KEEP = 100
const SHOWN = 10
// Times are only comparable on the same course and rules: change the number to start a new board.
const KEY = 'swingline-2'
const FASTEST = 35 // s; the lap is over 1000 m long and the test bot needs 50
const CLOCK_SLACK = 3 // s between the player's timing and the server's own, for messages on their way

const Entry = Schemas.Map({ address: Schemas.String, name: Schemas.String, clock: Schemas.Number, misses: Schemas.Int, falls: Schemas.Int })
export type Entry = Lap & { address: string; name: string }
const room = registerMessages({
  hello: Schemas.Map({}),
  start: Schemas.Map({}),
  lap: Schemas.Map({ clock: Schemas.Number, misses: Schemas.Int, falls: Schemas.Int }),
  board: Schemas.Map({ entries: Schemas.Array(Entry) }),
  // rank 0: the lap was not accepted
  ranked: Schemas.Map({ rank: Schemas.Int, record: Schemas.Boolean }),
  // grapple -1: let go
  hold: Schemas.Map({ grapple: Schemas.Int }),
  held: Schemas.Map({ address: Schemas.String, grapple: Schemas.Int })
})

// ---------------------------------------------------------------- client

export const board = { entries: [] as readonly Entry[], online: false }

export function initBoardLink(changed: () => void, ranked: (rank: number, record: boolean) => void) {
  room.onMessage('board', ({ entries }) => {
    board.entries = entries
    board.online = true
    changed()
  })
  room.onMessage('ranked', ({ rank, record }) => ranked(rank, record))
  room.onReady((ready) => {
    if (ready) void room.send('hello', {})
    else board.online = false
    changed()
  })
}
/** The first gate starts the clock. */
export const reportStart = () => { if (board.online) void room.send('start', {}) }
/** The last gate stops it. False when there is no server to send it to. */
export function reportLap({ clock, misses, falls }: Lap): boolean {
  if (board.online) void room.send('lap', { clock, misses, falls })
  return board.online
}
export const reportRope = (grapple: number) => { if (board.online) void room.send('hold', { grapple }) }
export const onRope = (happened: (address: string, grapple: number) => void) => {
  room.onMessage('held', ({ address, grapple }) => {
    if (address !== getPlayer()?.userId.toLowerCase()) happened(address, grapple)
  })
}

// ---------------------------------------------------------------- server

export async function serve(gates: number) {
  const started = new Map<string, number>()
  let entries: Entry[] = []
  const loaded = Storage.get<Entry[]>(KEY).then((saved) => {
    entries = saved ?? []
    console.log(`leaderboard: ${entries.length} saved`)
  })
  let saving = Promise.resolve()
  const send = (to?: string[]) => room.send('board', { entries: entries.slice(0, SHOWN) }, to && { to })

  room.onMessage('hello', async (_, context) => {
    if (!context) return
    await loaded
    void send([context.from])
  })
  room.onMessage('hold', ({ grapple }, context) => { if (context) void room.send('held', { address: context.from.toLowerCase(), grapple }) })
  room.onMessage('start', (_, context) => { if (context) started.set(context.from.toLowerCase(), Date.now()) })
  room.onMessage('lap', async ({ clock, misses, falls }, context) => {
    if (!context) return
    const address = context.from.toLowerCase(), now = Date.now(), begun = started.get(address)
    started.delete(address)
    await loaded
    const lap = { clock, misses, falls }, elapsed = begun === undefined ? 0 : (now - begun) / 1000
    const plausible = Number.isFinite(clock) && clock >= FASTEST && Math.abs(clock - elapsed) <= CLOCK_SLACK && misses >= 0 && misses <= gates && falls >= 0
    if (!plausible) {
      console.log(`leaderboard: refused ${address}`, JSON.stringify(lap), `server timed ${elapsed.toFixed(1)} s`)
      void room.send('ranked', { rank: 0, record: false }, { to: [context.from] })
      return
    }
    const best = entries.find((e) => e.address === address)
    const record = !best || lapTime(lap) < lapTime(best)
    if (record) {
      const name = getPlayer({ userId: address })?.name || `${address.slice(0, 6)}...${address.slice(-4)}`
      entries = [...entries.filter((e) => e !== best), { address, name, ...lap }].sort((a, b) => lapTime(a) - lapTime(b)).slice(0, KEEP)
      const saved = entries
      // one write at a time, so an older list never lands on a newer one
      saving = saving.then(async () => {
        if (!(await Storage.set(KEY, saved))) console.error('leaderboard: not saved')
      }).catch((e) => console.error('leaderboard: not saved', e))
      void send()
    }
    console.log(`leaderboard: ${address} ${lapTime(lap).toFixed(1)} s`, JSON.stringify(lap))
    void room.send('ranked', { rank: entries.findIndex((e) => e.address === address) + 1, record }, { to: [context.from] })
  })
}
