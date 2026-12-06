import { createValley } from './sim.js'

const KEY = 'fiorivalle-save-v1'
const SOUND_KEY = 'fiorivalle-sound'

function toB64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunk)))
  }
  return btoa(binary)
}

function fromB64(value) {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function packFloats(floats) {
  const bytes = new Uint8Array(floats.length * 2)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < floats.length; i++) {
    const clamped = Math.max(0, Math.min(1, floats[i]))
    view.setUint16(i * 2, Math.round(clamped * 65535), true)
  }
  return toB64(bytes)
}

export function unpackFloats(value, target) {
  const bytes = fromB64(value)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const count = Math.min(target.length, Math.floor(bytes.length / 2))
  for (let i = 0; i < count; i++) target[i] = view.getUint16(i * 2, true) / 65535
  return target
}

export function serialize(game, sound) {
  return {
    v: 1,
    seed: game.seed,
    clock: game.clock,
    seasonsSeen: game.seasonsSeen,
    goals: game.goals,
    didDig: game.didDig,
    nextId: game.nextId,
    namesUsed: game.namesUsed,
    bridgeCrossings: game.bridgeCrossings,
    settlerTimer: game.settlerTimer,
    elev: packFloats(game.elev),
    water: packFloats(game.water),
    green: packFloats(game.green),
    moisture: packFloats(game.moisture),
    growth: packFloats(game.growth),
    garden: packFloats(game.garden),
    objects: game.objects.map((obj) => ({
      id: obj.id,
      type: obj.type,
      x: obj.x,
      y: obj.y,
      age: 10,
      active: !!obj.active,
      spans: obj.spans
    })),
    houses: game.houses.map((house) => ({ ...house })),
    villagers: game.villagers.map((v) => ({
      id: v.id,
      name: v.name,
      houseId: v.houseId,
      x: v.x,
      y: v.y,
      state: v.state,
      timer: v.timer,
      hair: v.hair,
      shirt: v.shirt,
      dir: v.dir,
      fade: 1,
      withName: v.withName || '',
      goalKey: ''
    })),
    ducks: game.ducks.map((duck) => ({ id: duck.id, x: duck.x, y: duck.y, tx: duck.tx, ty: duck.ty })),
    sound: !!sound
  }
}

export function hydrate(data) {
  if (!data || data.v !== 1 || !Number.isFinite(data.seed)) throw new Error('salvataggio illeggibile')
  const game = createValley(data.seed)
  unpackFloats(data.elev, game.elev)
  unpackFloats(data.water, game.water)
  game.shown.set(game.water)
  unpackFloats(data.green, game.green)
  unpackFloats(data.moisture, game.moisture)
  unpackFloats(data.growth, game.growth)
  unpackFloats(data.garden, game.garden)
  game.clock = data.clock || game.clock
  game.seasonsSeen = data.seasonsSeen || 1
  game.goals = data.goals || {}
  game.didDig = !!data.didDig
  game.nextId = data.nextId || game.nextId
  game.namesUsed = data.namesUsed || []
  game.bridgeCrossings = data.bridgeCrossings || 0
  game.settlerTimer = data.settlerTimer || 3
  game.objects = data.objects || []
  game.houses = data.houses || []
  game.villagers = data.villagers || []
  game.ducks = data.ducks || []
  game.pathDirty = true
  game.undo = []
  return game
}

export function writeSave(game, sound) {
  try {
    localStorage.setItem(KEY, JSON.stringify(serialize(game, sound)))
    localStorage.setItem(SOUND_KEY, sound ? '1' : '0')
  } catch {
    /* il browser può rifiutare la memoria locale */
  }
}

export function readSave() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function readSoundPref() {
  return localStorage.getItem(SOUND_KEY) === '1'
}

export function clearSave() {
  localStorage.removeItem(KEY)
}
