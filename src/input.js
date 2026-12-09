import { applyBrush } from './sim.js'

// Cover the complete gesture, even when pointer events are sparse. Holding the
// pointer uses elapsed time; moving stamps overlapping sections of the channel.
export function paintSegment(world, from, to, tool, radius, strength, dt) {
  if (!to || tool === 'spring') return false
  const start = from || to
  const distance = Math.hypot(to.x - start.x, to.z - start.z)
  const count = Math.max(1, Math.ceil(distance / Math.max(0.15, radius * 0.28)))
  const duration = distance > 0.05 ? Math.max(dt, 0.18) : dt
  let changed = false
  for (let n = 1; n <= count; n++) {
    const t = n / count
    changed =
      applyBrush(
        world,
        start.x + (to.x - start.x) * t,
        start.z + (to.z - start.z) * t,
        tool,
        radius,
        strength * 3.6,
        duration
      ) || changed
  }
  return changed
}
