import { createWorld, updateWaterFields } from './sim.js'

const KEY = 'fiorivalle-save-v2'
const LEVEL_KEY = 'fiorivalle-islands-v1'
const BACKUP_KEY = 'fiorivalle-save-before-repair'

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
    binary += String.fromCharCode(
      ...bytes.subarray(i, Math.min(bytes.length, i + chunk))
    )
  }
  return btoa(binary)
}

function unpack(value, target, scale = 8) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const view = new DataView(bytes.buffer)
  const count = Math.min(target.length, Math.floor(bytes.length / 2))
  for (let i = 0; i < count; i++)
    target[i] = (view.getUint16(i * 2, true) / 65535) * scale
}

export function serialize(world) {
  return structuredClone({
    v: 4,
    nextId: world.nextId,
    rngState: world.rng.getState(),
    hasEdited: world.hasEdited,
    completed: world.completed,
    accumulator: world._accumulator || 0,
    moistTick: world._moistTick || 0,
    growAcc: world._growAcc || 0,
    bridgeTick: world._bridgeTick || 0,
    settleIn: world.settleIn,
    bridges: world.bridges,
    mill: world.mill,
    sheep: world.sheep,
    wear: pack(world.wear, 2),
    parched: pack(world.parched, 2),
    h0: pack(world.h0),
    w0: pack(world.w0),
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
    history: world.history.slice()
  })
}

export function hydrate(data) {
  if (!data || ![2, 3, 4].includes(data.v))
    throw new Error('salvataggio illeggibile')
  const world = createWorld(data.seed, data.level || 0)
  unpack(data.h, world.h)
  unpack(data.w, world.w, 8)
  if (data.green) unpack(data.green, world.green, 1)
  if (data.moisture) unpack(data.moisture, world.moisture, 1)
  if (data.wetTime) unpack(data.wetTime, world.wetTime, 240)
  if (data.h0) unpack(data.h0, world.h0)
  if (data.w0) unpack(data.w0, world.w0)
  if (data.wear) unpack(data.wear, world.wear, 2)
  if (data.parched) unpack(data.parched, world.parched, 2)
  world.springs = data.springs?.length ? data.springs : world.springs
  if (data.plants) world.plants = data.plants
  world.houses = data.houses || []
  world.villagers = data.villagers || []
  world.history = data.history || []
  world.time = data.time ?? world.time
  world.simTime = data.simTime ?? 0
  world.levelIndex = data.level || 0
  world.hasEdited = data.hasEdited ?? world.history.length > 0
  if (data.v < 4 && !world.hasEdited)
    for (const plant of world.plants) plant.born = -10
  world.completed = data.completed || false
  world.bridges = data.bridges || []
  world.mill = data.mill || null
  world.sheep = data.sheep || []
  world.settleIn = data.settleIn ?? world.settleIn
  world._accumulator = data.accumulator || 0
  world._moistTick = data.moistTick || 0
  world._growAcc = data.growAcc || 0
  world._bridgeTick = data.bridgeTick || 0
  const ids = [
    ...world.plants,
    ...world.houses,
    ...world.villagers,
    ...world.sheep
  ].map((item) => Number(item.id) || 0)
  world.nextId = Math.max(data.nextId || 1, ...ids.map((id) => id + 1))
  if (data.rngState != null) world.rng.setState(data.rngState)
  updateWaterFields(world)
  world.stats.people = world.villagers.length
  world.stats.houses = world.houses.length
  world.stats.trees = world.plants.filter((p) => p.kind === 'tree').length
  return world
}

export function writeSave(world) {
  try {
    const data = serialize(world)
    const old = localStorage.getItem(KEY)
    if (old && !localStorage.getItem(BACKUP_KEY))
      localStorage.setItem(BACKUP_KEY, old)
    const levels = JSON.parse(localStorage.getItem(LEVEL_KEY) || '{}')
    levels[data.level] = data
    localStorage.setItem(LEVEL_KEY, JSON.stringify(levels))
    localStorage.setItem(KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

export function readSave(level) {
  try {
    if (level != null)
      return JSON.parse(localStorage.getItem(LEVEL_KEY) || '{}')[level] || null
    const raw = localStorage.getItem(KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
