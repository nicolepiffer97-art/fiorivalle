import { createWorld } from './sim.js'

const KEY = 'fiorivalle-save-v2'

function pack(floats, scale = 8) {
  const bytes = new Uint8Array(floats.length * 2)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < floats.length; i++) {
    const v = Math.max(0, Math.min(scale, floats[i])) / scale
    view.setUint16(i * 2, Math.round(v * 65535), true)
  }
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunk)))
  }
  return btoa(binary)
}

function unpack(value, target, scale = 8) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const view = new DataView(bytes.buffer)
  const count = Math.min(target.length, Math.floor(bytes.length / 2))
  for (let i = 0; i < count; i++) target[i] = (view.getUint16(i * 2, true) / 65535) * scale
}

export function serialize(world) {
  return {
    v: 3,
    seed: world.seed,
    level: world.levelIndex || 0,
    time: world.time,
    simTime: world.simTime,
    h: pack(world.h),
    w: pack(world.w),
    green: pack(world.green, 1),
    moisture: pack(world.moisture, 1),
    wetTime: pack(world.wetTime, 240),
    springs: world.springs,
    plants: world.plants,
    houses: world.houses,
    villagers: world.villagers,
    history: world.history.slice(-1500)
  }
}

export function hydrate(data) {
  if (!data || (data.v !== 2 && data.v !== 3)) throw new Error('salvataggio illeggibile')
  const world = createWorld(data.seed, data.level || 0)
  unpack(data.h, world.h)
  unpack(data.w, world.w, 8)
  if (data.green) unpack(data.green, world.green, 1)
  if (data.moisture) unpack(data.moisture, world.moisture, 1)
  if (data.wetTime) unpack(data.wetTime, world.wetTime, 240)
  world.springs = data.springs?.length ? data.springs : world.springs
  if (data.plants) world.plants = data.plants
  world.houses = data.houses || []
  world.villagers = data.villagers || []
  world.history = data.history || []
  world.time = data.time ?? world.time
  world.simTime = data.simTime ?? 0
  world.levelIndex = data.level || 0
  return world
}

export function writeSave(world) {
  try { localStorage.setItem(KEY, JSON.stringify(serialize(world))) } catch { /* pieno */ }
}

export function readSave() {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
