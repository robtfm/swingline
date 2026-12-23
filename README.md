# Swingline

A grapple-swing race for Decentraland. A lap is about a kilometre, 21 gates in six stretches:
the Avenue, the Climb, the Spire, the Dive, the Undercity and the Way Home. Hold to throw a rope to the marked grapple point,
let go on the way up to fly.

The scene simulates the player itself (runs, falls, rope, towers) and carries the avatar along with `AvatarMovement`. It
needs an Explorer that supports that component, and the pinned SDK build.

| | |
|---|---|
| Mouse | look; the rope goes to the point nearest to where you look |
| WASD | steer, the way you look |
| Space, or the left mouse button | jump on a roof; in the air hold to swing, let go to fly |
| F | back in through the last gate |
| 1 / 2 / 3 | restart / watch a demo lap / music |

- Let go with the rope 28 to 62 degrees past the bottom, on the way up, for a push forwards. They chain.
- The first gate starts the clock and the last one, marked FINISH, stops it. The start roof is just after it.
- A missed gate costs 2 s. Hitting the street throws you back in through the last gate.
- Ropes up to 68 m reach back up from the low roofs, and long ones winch in fast.

## Working on it

Node 24. `npm run build`, then `npm run start -- --no-client`, and open
https://decentraland.org/play/?realm=http://localhost:8000&position=0,0 (dcl.dev also runs it, but cannot join a local
scene's room, so there is no leaderboard and no ropes on other players)

- `src/sim/` has no SDK import: `city.ts` (line, gates, towers), `swinger.ts` (the feel: all its numbers are at the top),
  `race.ts`, and `pilot.ts`, which plays the demo.
- `npm run bot` plays laps with several levels of skill and prints times, misses and falls.
- `src/room.ts` is both sides of the server: it times each lap itself, keeps every player's best and passes on who holds which
  grapple point. Change `KEY` there when the course or the rules change, or old times stay on the board.
- `assets/models/solid.glb` holds the towers as colliders. They keep the camera out; `swinger.ts` keeps the player out.
- `npm run assets` after a change to `city.ts` or a pose; `npm run assets -- models` skips the sounds, which need `lame`.
- `node tools/client.mjs` drives a headless Chrome; its first lines say how.
- The main file is `bin/swingline.js`, not `bin/index.js`: whenever the Creator Hub's editor starts it writes its own empty script to
  `bin/index.js`, and a publish at that moment uploads the empty one.
- `WORKAROUND(name)` in the code: see `WORKAROUNDS.md` in marble-run.
