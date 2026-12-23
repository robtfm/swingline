// The Explorer's own camera, turned by the player. Everything here only reads it.
import { engine, Transform } from '@dcl/sdk/ecs'
import { dot, len, rotate, V, v } from './sim/vec'

const camera = () => Transform.getOrNull(engine.CameraEntity)
export const viewDirection = (): V => { const c = camera(); return c ? rotate(c.rotation, v(0, 0, 1)) : v(0, 0, 1) }
/** What the movement keys are relative to. */
export const viewYaw = () => { const d = viewDirection(); return Math.atan2(d.x, d.z) }
export const cameraPosition = (): V => camera()?.position ?? v(0, 0, 0)
export const speedAlongView = (velocity: V) => (len(velocity) < 1 ? 0 : dot(velocity, viewDirection()))
