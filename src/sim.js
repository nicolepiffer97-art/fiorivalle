import { hash2, mulberry32 } from './rng.js'

export const N = 64
export const CELL = 0.5
export const SIZE = (N - 1) * CELL
export const DAY = 140

export const LEVELS = [
  { id: 'oasi', biome: 'oasis', flora: 'grove', goal: "Porta l'acqua fino al laghetto", kind: 'pond', grow: { reed: 5, bush: 20, tree: 60, green: 3.4 } },
  { id: 'piante', biome: 'oasis', flora: 'few', goal: 'Fai crescere 20 piante', kind: 'plants', count: 20, grow: { reed: 5, bush: 18, tree: 55, green: 3.1 } },
  { id: 'deserto', biome: 'desert', flora: 'none', goal: 'Ospita 5 famiglie', kind: 'houses', count: 5, settleIn: 8, settleEvery: 12, grow: { reed: 10, bush: 30, tree: 85, green: 2.1 } },
  { id: 'autunno', biome: 'autumn', flora: 'autumn', goal: 'Costruisci un mulino', kind: 'mill', grow: { reed: 12, bush: 34, tree: 95, green: 1.7 } },
  { id: 'palude', biome: 'marsh', flora: 'reeds', goal: 'Fai cadere una cascata dal bordo', kind: 'falls', grow: { reed: 8, bush: 26, tree: 90, green: 2.3 } },
  { id: 'bosco', biome: 'oasis', flora: 'few', goal: 'Fai crescere 8 alberi', kind: 'trees', count: 8, grow: { reed: 8, bush: 22, tree: 48, green: 2.4 } },
  { id: 'neve', biome: 'snow', flora: 'pines', goal: "Porta l'acqua al prato innevato", kind: 'pond', grow: { reed: 14, bush: 40, tree: 110, green: 1.6 } },
  { id: 'verde', biome: 'desert', flora: 'none', goal: 'Fai rinverdire la valle', kind: 'grass', count: 0.18, grow: { reed: 9, bush: 28, tree: 80, green: 2.5 } }
]

export function levelDef(index = 0) {
  const i = Math.max(0, Math.min(LEVELS.length - 1, index | 0))
  return LEVELS[i]
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]]

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v))
}
function smooth(t) {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}
function lerp(a, b, t) {
  return a + (b - a) * t
}
function angDiff(a, b) {
  let d = a - b
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}
function snap15(rad) {
  const step = (15 * Math.PI) / 180
  return Math.round(rad / step) * step
}

export function idx(x, z) {
  return z * N + x
}
export function inb(x, z) {
  return x >= 0 && z >= 0 && x < N && z < N
}
export function worldToCell(x, z) {
  return { ix: clamp(Math.round(x / CELL), 0, N - 1), iz: clamp(Math.round(z / CELL), 0, N - 1) }
}
export function cellWorld(ix, iz) {
  return { x: ix * CELL, z: iz * CELL }
}

function heightAt(world, x, z) {
  const { ix, iz } = worldToCell(x, z)
  return world.h[idx(ix, iz)]
}

export function createWorld(seed = 1, levelIndex = 0) {
  const level = levelDef(levelIndex)
  const biome = level.biome
  const n = N * N
  const h = new Float32Array(n)
  const w = new Float32Array(n)
  const cx = (N - 1) / 2
  const cz = (N - 1) / 2
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const dx = x - cx
      const dz = z - cz
      const d = Math.hypot(dx, dz) * CELL
      let height
      if (biome === 'oasis') {
        const mound = 1.05 + 0.62 * smooth(1 - d / 15.5)
        const bowl = d < 3.1 ? Math.pow(1 - d / 3.1, 2) * 0.62 : 0
        const nse = (hash2(x, z, seed) - 0.5) * 0.07 + (hash2(x >> 1, z >> 1, seed + 4) - 0.5) * 0.1
        height = mound - bowl + nse
        if (hash2(x, z, seed + 9) > 0.965 && d > 4 && d < 14) height += 0.35
      } else if (biome === 'desert') {
        const mound = 0.78 + 0.22 * smooth(1 - d / 18)
        const bowl = d < 2.4 ? Math.pow(1 - d / 2.4, 2) * 0.42 : 0
        const nse = (hash2(x, z, seed) - 0.5) * 0.04
        height = mound - bowl + nse
        if (hash2(x, z, seed + 9) > 0.93 && d > 3.5 && d < 14) height += 0.28
      } else if (biome === 'autumn') {
        const mound = 0.95 + 0.7 * smooth(1 - d / 16)
        const hills = Math.sin(x * 0.33 + seed) * Math.cos(z * 0.27) * 0.28
        const bowl = d < 2.8 ? Math.pow(1 - d / 2.8, 2) * 0.5 : 0
        height = mound + hills - bowl
      } else if (biome === 'marsh') {
        const mound = 0.62 + 0.16 * smooth(1 - d / 14)
        const bowl = d < 3.4 ? Math.pow(1 - d / 3.4, 2) * 0.28 : 0
        const pool = hash2(x >> 2, z >> 2, seed + 6) > 0.72 && d > 4 && d < 11 ? 0.22 : 0
        height = mound - bowl - pool
      } else {
        const mound = 1.15 + 0.55 * smooth(1 - d / 13.5)
        const bowl = d < 2.6 ? Math.pow(1 - d / 2.6, 2) * 0.48 : 0
        const nse = (hash2(x, z, seed) - 0.5) * 0.05
        height = mound - bowl + nse
      }
      h[idx(x, z)] = clamp(height, 0.28, 5.5)
    }
  }
  let surface = Infinity
  const sx = Math.round(cx)
  const sz = Math.round(cz)
  for (let z = sz - 8; z <= sz + 8; z++) {
    for (let x = sx - 8; x <= sx + 8; x++) {
      if (!inb(x, z)) continue
      const d = Math.hypot(x - sx, z - sz) * CELL
      if (d > 2.7 && d < 3.6) surface = Math.min(surface, h[idx(x, z)])
    }
  }
  surface -= 0.05
  for (let z = sz - 9; z <= sz + 9; z++) {
    for (let x = sx - 9; x <= sx + 9; x++) {
      if (!inb(x, z)) continue
      const d = Math.hypot(x - sx, z - sz) * CELL
      if (d >= 2.5 && d <= 4.1) {
        const i = idx(x, z)
        if (h[i] < surface + 0.09) h[i] = surface + 0.09
      }
    }
  }
  for (let z = sz - 7; z <= sz + 7; z++) {
    for (let x = sx - 7; x <= sx + 7; x++) {
      if (!inb(x, z)) continue
      const i = idx(x, z)
      if (h[i] < surface) w[i] = surface - h[i]
    }
  }
  if (biome === 'marsh') {
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const d = Math.hypot(x - sx, z - sz) * CELL
        if (d < 4.2 || d > 10.5) continue
        if (hash2(x >> 2, z >> 2, seed + 6) <= 0.72) continue
        const i = idx(x, z)
        w[i] = Math.max(w[i], 0.08)
      }
    }
  }
  const world = {
    seed,
    levelIndex: LEVELS.indexOf(level),
    biome,
    goal: level.goal,
    grow: level.grow,
    settleEvery: level.settleEvery || 30,
    h,
    w,
    h0: new Float32Array(h),
    w0: new Float32Array(w),
    moisture: new Float32Array(n),
    green: new Float32Array(n),
    wetTime: new Float32Array(n),
    wear: new Float32Array(n),
    flowx: new Float32Array(n),
    flowz: new Float32Array(n),
    outflow: new Float32Array(n),
    parched: new Float32Array(n),
    _buf: new Float32Array(n),
    springs: [{ ix: sx, iz: sz, level: surface }],
    plants: [],
    houses: [],
    villagers: [],
    sheep: [],
    bridges: [],
    mill: null,
    falls: [],
    dust: [],
    steam: [],
    drops: [],
    sprouts: [],
    target: null,
    nextId: 1,
    time: 0.64 * DAY,
    simTime: 0,
    settleIn: level.settleIn ?? 18,
    rng: mulberry32(seed ^ 0x9e3779b9),
    history: [],
    replaying: false,
    stats: { people: 0, houses: 0, trees: 0, channel: 0 },
    _moistTick: 0
  }
  if (level.kind === 'pond') carveTarget(world, level.biome === 'snow' ? -20 : 22, level.biome === 'snow' ? 8 : 2)
  seedOasis(world)
  refresh(world)
  return world
}

function carveTarget(world, ox, oz) {
  const s = world.springs[0]
  const tx = clamp(s.ix + ox, 5, N - 6)
  const tz = clamp(s.iz + oz, 5, N - 6)
  world.target = { ix: tx, iz: tz, r: 3.1, approach: 12 }
  for (let z = tz - 8; z <= tz + 8; z++) {
    for (let x = tx - 8; x <= tx + 8; x++) {
      if (!inb(x, z)) continue
      const dSpring = Math.hypot(x - s.ix, z - s.iz) * CELL
      if (dSpring < 6.2) continue
      const d = Math.hypot(x - tx, z - tz) * CELL
      if (d > 3.5) continue
      const i = idx(x, z)
      const bowl = Math.pow(1 - d / 3.5, 2) * 0.62
      world.h[i] = Math.max(0.28, world.h[i] - bowl)
      world.w[i] = 0
    }
  }
}

function floraOf(world) {
  const level = levelDef(world.levelIndex || 0)
  if (level.flora === 'few') return [
    ['tree', 1.6, 0.3], ['tree', -1.4, 1.1],
    ['bush', 0.8, 1.2], ['reed', 0.4, -0.5]
  ]
  if (level.flora === 'none') return [['reed', 0.45, 0.2]]
  if (level.flora === 'reeds') return [
    ['reed', 0.7, 0.2], ['reed', -0.6, 0.5], ['reed', 0.2, -0.8], ['reed', -0.3, -0.4],
    ['reed', 1.3, 0.9], ['bush', -1.4, 1.2], ['bush', 1.6, -1.1]
  ]
  if (level.flora === 'autumn') return [
    ['tree', 2.4, 0.5], ['tree', -2.1, 1.4], ['tree', 0.4, -2.5], ['tree', -2.8, -0.6],
    ['bush', 1.3, 1.6], ['bush', -0.8, 2.1]
  ]
  if (level.flora === 'pines') return [
    ['tree', 2.1, -0.4], ['tree', -1.8, 1.3], ['bush', 0.6, 1.4]
  ]
  return [
    ['tree', 3.4, 0.8], ['tree', -2.8, 2.4], ['tree', 0.5, -3.3], ['tree', -3.5, -1.5], ['tree', 3.2, -2.2],
    ['bush', 1.2, 1.5], ['bush', -0.6, 2.2], ['bush', 2.4, 1.1], ['bush', -2.1, 0.4],
    ['reed', 0.8, 0.2], ['reed', -0.5, 0.7], ['reed', 0.3, -0.9], ['reed', -0.9, -0.4]
  ]
}

function seedOasis(world) {
  const s = world.springs[0]
  const biome = world.biome || 'oasis'
  const reach = biome === 'desert' || biome === 'snow' ? 3.2 : biome === 'marsh' ? 8.2 : 7.4
  const greenR = biome === 'desert' ? 2.2 : biome === 'snow' ? 2.6 : reach - 0.8
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - s.ix, z - s.iz) * CELL
      const i = idx(x, z)
      if (d < reach) {
        world.moisture[i] = Math.max(world.moisture[i], clamp(1 - d / (reach + 0.2), 0, 1))
        world.green[i] = Math.max(world.green[i], clamp(1 - d / greenR, 0, 1) * (biome === 'snow' ? 0.35 : 1))
        world.wetTime[i] = d < 1.3 ? 8 : world.wetTime[i]
      }
      if (biome === 'marsh' && world.w[i] > 0.04) world.moisture[i] = Math.max(world.moisture[i], 0.8)
    }
  }
  if (world.target) {
    const t = world.target
    for (let z = t.iz - 3; z <= t.iz + 3; z++) {
      for (let x = t.ix - 3; x <= t.ix + 3; x++) {
        if (!inb(x, z)) continue
        const d = Math.hypot(x - t.ix, z - t.iz) * CELL
        if (d < 2.4) world.green[idx(x, z)] = Math.max(world.green[idx(x, z)], biome === 'snow' ? 0.42 : 0.15)
      }
    }
  }
  for (const [kind, ox, oz] of floraOf(world)) {
    const x = s.ix * CELL + ox
    const z = s.iz * CELL + oz
    const { ix, iz } = worldToCell(x, z)
    let variant = hash2(ix, iz, world.seed + 3)
    if (biome === 'autumn') variant = 0.72 + variant * 0.28
    if (biome === 'snow') variant = 0.15 + variant * 0.2
    world.plants.push({
      id: world.nextId++,
      kind,
      ix,
      iz,
      x,
      z,
      born: -10,
      variant
    })
  }
}

function springLevel(world, i) {
  for (const s of world.springs) {
    if (idx(s.ix, s.iz) === i) return s.level
  }
  return null
}

function waterSubstep(world) {
  const { h, w } = world
  const dst = world._buf
  dst.fill(0)
  const fx = world.flowx
  const fz = world.flowz
  const out = world.outflow
  for (let i = 0; i < w.length; i++) {
    fx[i] *= 0.82
    fz[i] *= 0.82
    out[i] *= 0.8
  }
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const i = idx(x, z)
      let vol = w[i]
      if (vol < 0.0008) continue
      const surface = h[i] + vol
      let sum = 0
      const ns = []
      for (let k = 0; k < 4; k++) {
        const nx = x + DIRS[k][0]
        const nz = z + DIRS[k][1]
        if (!inb(nx, nz)) {
          if (vol > 0.02) {
            const spill = vol * 0.45
            vol -= spill
            out[i] += spill
            world._edge = (world._edge || 0) + spill
          }
          continue
        }
        const j = idx(nx, nz)
        if (world.parched && world.parched[j] > 0.05) continue
        const drop = surface - (h[j] + w[j])
        if (drop <= 0.004) continue
        const weight = drop
        ns.push(j, weight, DIRS[k][0], DIRS[k][1])
        sum += weight
      }
      if (sum <= 0) {
        dst[i] += vol
        continue
      }
      const send = vol * 0.62
      dst[i] += vol - send
      for (let k = 0; k < ns.length; k += 4) {
        const portion = send * (ns[k + 1] / sum)
        dst[ns[k]] += portion
        fx[i] += ns[k + 2] * portion
        fz[i] += ns[k + 3] * portion
        out[i] += portion
      }
    }
  }
  w.set(dst)
  for (const s of world.springs) {
    const i = idx(s.ix, s.iz)
    if (world.parched && world.parched[i] > 0.05) continue
    const need = s.level - h[i]
    if (need > 0 && w[i] < need) w[i] = need
  }
  for (let i = 0; i < w.length; i++) {
    if (w[i] < 0.0006) w[i] = 0
    else if (w[i] > 1.4) w[i] = 1.4
  }
}

function diffuseMoisture(world) {
  const next = world._buf
  next.set(world.moisture)
  for (let i = 0; i < world.w.length; i++) {
    if (world.w[i] > 0.025) next[i] = 1
    else next[i] *= 0.985
  }
  for (let z = 1; z < N - 1; z++) {
    for (let x = 1; x < N - 1; x++) {
      const i = idx(x, z)
      if (world.w[i] > 0.025) continue
      let m = next[i]
      m = Math.max(m, world.moisture[idx(x + 1, z)] * 0.86)
      m = Math.max(m, world.moisture[idx(x - 1, z)] * 0.86)
      m = Math.max(m, world.moisture[idx(x, z + 1)] * 0.86)
      m = Math.max(m, world.moisture[idx(x, z - 1)] * 0.86)
      next[i] = m
    }
  }
  world.moisture.set(next)
}

function distToWater(world, ix, iz) {
  let best = 99
  const r = 10
  for (let z = iz - r; z <= iz + r; z++) {
    for (let x = ix - r; x <= ix + r; x++) {
      if (!inb(x, z)) continue
      if (world.w[idx(x, z)] > 0.03) best = Math.min(best, Math.hypot(x - ix, z - iz) * CELL)
    }
  }
  return best
}

function growTimes(world) {
  return world.grow || { reed: 28, bush: 58, tree: 150, green: 1.4 }
}

function grow(world, dt) {
  const pace = growTimes(world)
  const sprouts = []
  for (let i = 0; i < world.moisture.length; i++) {
    const target = smooth(world.moisture[i] * 1.15)
    world.green[i] = lerp(world.green[i], target, 1 - Math.exp(-dt * pace.green))
    if (world.moisture[i] > 0.28 && world.w[i] < 0.05) world.wetTime[i] += dt
  }
  world._growAcc = (world._growAcc || 0) + dt
  if (world._growAcc < 0.35) {
    world.sprouts = world.sprouts || []
    return
  }
  world._growAcc = 0
  const occupied = new Uint8Array(N * N)
  for (const p of world.plants) occupied[idx(p.ix, p.iz)] = 1
  let budget = world.plants.length > 110 ? 0 : 14
  const s = world.springs[0]
  for (let n = 0; n < 260 && (budget > 0 || sprouts.length < 18); n++) {
    const x = clamp(Math.round(s.ix + (world.rng() - 0.5) * 40), 1, N - 2)
    const z = clamp(Math.round(s.iz + (world.rng() - 0.5) * 40), 1, N - 2)
    const i = idx(x, z)
    if (occupied[i] || world.w[i] > 0.04) continue
    const dist = distToWater(world, x, z)
    const wet = world.wetTime[i]
    let kind = null
    let need = 0
    if (dist < 1.7 && world.green[i] > 0.28) {
      kind = 'reed'
      need = pace.reed
    } else if (dist < 4.4 && world.green[i] > 0.38 && hash2(x, z, 11) > 0.42) {
      kind = 'bush'
      need = pace.bush
    } else if (dist > 1.6 && dist < 8.5 && world.green[i] > 0.48 && hash2(x, z, 17) > 0.7) {
      kind = 'tree'
      need = pace.tree
    }
    if (!kind) continue
    if (wet < need) {
      if (wet > need * 0.82 && sprouts.length < 8) {
        sprouts.push({ x: x * CELL, z: z * CELL, kind, k: clamp(wet / need, 0, 1) })
      }
      continue
    }
    if (budget <= 0) continue
    if (kind === 'tree') {
      let near = false
      for (const p of world.plants) {
        if (p.kind === 'tree' && Math.hypot(p.ix - x, p.iz - z) < 3.2) near = true
      }
      if (near) continue
    }
    let variant = hash2(x, z, world.seed + 3)
    if (world.biome === 'autumn') variant = 0.72 + variant * 0.28
    if (world.biome === 'snow') variant = 0.12 + variant * 0.2
    world.plants.push({
      id: world.nextId++,
      kind,
      ix: x,
      iz: z,
      x: x * CELL,
      z: z * CELL,
      born: world.simTime,
      variant
    })
    occupied[i] = 1
    budget--
  }
  world.sprouts = sprouts
}

function flatDry(world, ix, iz) {
  let min = Infinity
  let max = -Infinity
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const x = ix + dx
      const z = iz + dz
      if (!inb(x, z)) return false
      const i = idx(x, z)
      if (world.w[i] > 0.028) return false
      min = Math.min(min, world.h[i])
      max = Math.max(max, world.h[i])
    }
  }
  if (max - min > 0.16) return false
  for (const p of world.plants) {
    if (p.kind === 'tree' && Math.hypot(p.ix - ix, p.iz - iz) < 6.4) return false
  }
  const dist = distToWater(world, ix, iz)
  if (dist < 2 || dist > 8) return false
  for (const house of world.houses) {
    if (!house.alive) continue
    if (Math.hypot(house.x - ix * CELL, house.z - iz * CELL) < 4.8) return false
  }
  return true
}

function nearestWaterPoint(world, x, z) {
  let best = null
  let bestD = 1e9
  const { ix, iz } = worldToCell(x, z)
  for (let zz = iz - 16; zz <= iz + 16; zz++) {
    for (let xx = ix - 16; xx <= ix + 16; xx++) {
      if (!inb(xx, zz) || world.w[idx(xx, zz)] < 0.04) continue
      const wx = xx * CELL
      const wz = zz * CELL
      const d = (wx - x) ** 2 + (wz - z) ** 2
      if (d < bestD) {
        bestD = d
        best = { x: wx, z: wz }
      }
    }
  }
  return best
}

function houseYaw(world, x, z) {
  const water = nearestWaterPoint(world, x, z) || { x, z: z + 1 }
  let ang = Math.atan2(water.x - x, water.z - z)
  let neighbor = null
  let nd = 1e9
  for (const house of world.houses) {
    if (!house.alive) continue
    const d = Math.hypot(house.x - x, house.z - z)
    if (d < nd) {
      nd = d
      neighbor = house
    }
  }
  if (neighbor) {
    const toward = Math.atan2(neighbor.x - x, neighbor.z - z)
    ang += angDiff(toward, ang) * 0.28
  }
  ang = snap15(ang)
  if (neighbor && Math.abs(angDiff(ang, neighbor.yaw)) < (25 * Math.PI) / 180) ang = neighbor.yaw
  return ang
}

function sampleNine(world, x, z) {
  const samples = []
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const sx = x + i * 0.7
      const sz = z + j * 0.7
      samples.push({ x: sx, z: sz, h0: heightAt(world, sx, sz) })
    }
  }
  return samples
}

function trySettle(world) {
  const s = world.springs[0]
  for (let n = 0; n < 420; n++) {
    const ix = clamp(Math.round(s.ix + (world.rng() - 0.5) * 40), 3, N - 4)
    const iz = clamp(Math.round(s.iz + (world.rng() - 0.5) * 40), 3, N - 4)
    if (!flatDry(world, ix, iz)) continue
    const x = ix * CELL
    const z = iz * CELL
    const house = {
      id: world.nextId++,
      x,
      z,
      yaw: houseYaw(world, x, z),
      born: world.simTime,
      alive: true,
      samples: sampleNine(world, x, z),
      style: world.rng()
    }
    world.houses.push(house)
    const names = ['Nina', 'Marco', 'Giulia', 'Leo', 'Chiara', 'Pietro', 'Adele', 'Elio']
    const count = 2
    for (let k = 0; k < count; k++) {
      world.villagers.push({
        id: world.nextId++,
        houseId: house.id,
        x: x + (k - 0.5) * 0.4,
        z: z + 0.8,
        tx: x,
        tz: z,
        wait: world.rng() * 2
      })
    }
    wearPath(world, house)
    return house
  }
  return null
}

function wearPath(world, house) {
  const water = nearestWaterPoint(world, house.x, house.z)
  const targets = []
  if (water) targets.push(water)
  for (const other of world.houses) {
    if (other.id !== house.id && other.alive) targets.push(other)
  }
  for (const target of targets) stampLine(world, house.x, house.z, target.x, target.z)
}

function stampLine(world, x0, z0, x1, z1) {
  const dist = Math.hypot(x1 - x0, z1 - z0)
  const steps = Math.max(1, Math.ceil(dist / 0.35))
  let crossed = null
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    const x = lerp(x0, x1, t)
    const z = lerp(z0, z1, t)
    const { ix, iz } = worldToCell(x, z)
    const i = idx(ix, iz)
    if (world.w[i] > 0.05) {
      if (!crossed) crossed = { x, z, ix, iz }
    } else {
      world.wear[i] = Math.min(1.4, world.wear[i] + 0.55)
      if (crossed) {
        const span = Math.hypot(x - crossed.x, z - crossed.z)
        if (span < 3.8 && span > 0.45) {
          const yaw = Math.atan2(x - crossed.x, z - crossed.z)
          const id = `${crossed.ix},${crossed.iz}`
          if (!world.bridges.some((b) => b.id === id)) {
            world.bridges.push({ id, x: (x + crossed.x) / 2, z: (z + crossed.z) / 2, yaw, len: span })
          }
        }
        crossed = null
      }
    }
  }
}

function checkHouses(world) {
  for (const house of world.houses) {
    if (!house.alive) continue
    let broken = false
    for (const sample of house.samples) {
      if (Math.abs(heightAt(world, sample.x, sample.z) - sample.h0) > 0.15) broken = true
    }
    if (!broken) continue
    house.alive = false
    world.dust.push({ x: house.x, z: house.z, life: 0.8 })
    world.villagers = world.villagers.filter((v) => v.houseId !== house.id)
  }
  world.houses = world.houses.filter((h) => h.alive)
}

function updatePeople(world, dt) {
  const night = nightAmount(world) > 0.55
  for (const v of world.villagers) {
    const home = world.houses.find((h) => h.id === v.houseId && h.alive)
    if (!home) continue
    if (night) {
      v.x = lerp(v.x, home.x, 1 - Math.exp(-dt * 2))
      v.z = lerp(v.z, home.z, 1 - Math.exp(-dt * 2))
      v.home = Math.hypot(v.x - home.x, v.z - home.z) < 0.45
      continue
    }
    v.home = false
    v.wait -= dt
    if (v.wait <= 0 || Math.hypot(v.tx - v.x, v.tz - v.z) < 0.3) {
      const water = nearestWaterPoint(world, home.x, home.z)
      if (world.rng() < 0.5 && water) {
        v.tx = water.x + (world.rng() - 0.5)
        v.tz = water.z + (world.rng() - 0.5)
      } else {
        v.tx = home.x + (world.rng() - 0.5) * 6
        v.tz = home.z + (world.rng() - 0.5) * 6
      }
      v.wait = 3 + world.rng() * 4
    }
    const dx = v.tx - v.x
    const dz = v.tz - v.z
    const mag = Math.hypot(dx, dz) || 1
    const step = Math.min(mag, dt * 0.85)
    const nx = v.x + (dx / mag) * step
    const nz = v.z + (dz / mag) * step
    const { ix, iz } = worldToCell(nx, nz)
    if (world.w[idx(ix, iz)] > 0.08) continue
    v.x = nx
    v.z = nz
    v.moving = step > 0.002
    world.wear[idx(ix, iz)] = Math.min(1.5, world.wear[idx(ix, iz)] + dt * 0.35)
  }
}

function updateSheep(world, dt) {
  let grass = 0
  for (let i = 0; i < world.green.length; i += 3) if (world.green[i] > 0.55) grass++
  if (world.sheep.length < 4 && grass > 70 && world.rng() < dt * 0.15) {
    const s = world.springs[0]
    world.sheep.push({
      id: world.nextId++,
      x: s.ix * CELL + (world.rng() - 0.5) * 6,
      z: s.iz * CELL + (world.rng() - 0.5) * 6,
      tx: 0,
      tz: 0,
      wait: 0
    })
  }
  for (const sheep of world.sheep) {
    sheep.wait -= dt
    if (sheep.wait <= 0) {
      sheep.tx = sheep.x + (world.rng() - 0.5) * 3
      sheep.tz = sheep.z + (world.rng() - 0.5) * 3
      sheep.wait = 2 + world.rng() * 3
    }
    const dx = sheep.tx - sheep.x
    const dz = sheep.tz - sheep.z
    const mag = Math.hypot(dx, dz) || 1
    const step = Math.min(mag, dt * 0.35)
    const { ix, iz } = worldToCell(sheep.x + dx / mag, sheep.z + dz / mag)
    if (world.green[idx(ix, iz)] < 0.3 || world.w[idx(ix, iz)] > 0.05) {
      sheep.wait = 0
      continue
    }
    sheep.x += (dx / mag) * step
    sheep.z += (dz / mag) * step
  }
}

function scanBridges(world) {
  if (world.bridges.length > 8) return
  for (let z = 1; z < N - 1; z++) {
    for (let x = 1; x < N - 1; x++) {
      if (world.wear[idx(x, z)] < 0.3) continue
      for (const [dx, dz] of DIRS) {
        let nx = x + dx
        let nz = z + dz
        let span = 0
        while (span < 8 && inb(nx, nz) && world.w[idx(nx, nz)] > 0.045) {
          nx += dx
          nz += dz
          span++
        }
        if (span < 1 || span > 7 || !inb(nx, nz) || world.w[idx(nx, nz)] > 0.04) continue
        const id = `${x},${z}:${dx},${dz}`
        if (world.bridges.some((b) => b.id === id)) continue
        world.bridges.push({
          id,
          x: ((x + nx) / 2) * CELL,
          z: ((z + nz) / 2) * CELL,
          yaw: Math.atan2(dx, dz),
          len: Math.max(CELL * 1.4, Math.hypot(nx - x, nz - z) * CELL)
        })
        if (world.bridges.length > 8) return
      }
    }
  }
}

function updateMill(world) {
  if (world.mill) {
    world.mill.spin += world.mill.speed
    return
  }
  let best = null
  let bestF = 0.18
  for (let z = 1; z < N - 1; z++) {
    for (let x = 1; x < N - 1; x++) {
      const i = idx(x, z)
      if (world.w[i] < 0.05) continue
      const speed = Math.hypot(world.flowx[i], world.flowz[i])
      if (speed < bestF) continue
      for (const [dx, dz] of DIRS) {
        const j = idx(x + dx, z + dz)
        if (world.w[j] < 0.03 && world.h[j] < 4) {
          bestF = speed
          best = { x: (x + dx * 0.35) * CELL, z: (z + dz * 0.35) * CELL, yaw: Math.atan2(world.flowx[i], world.flowz[i]), speed }
        }
      }
    }
  }
  if (best) world.mill = { ...best, spin: 0, born: world.simTime }
}

function updateFalls(world) {
  const falls = []
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      const i = idx(x, z)
      if (world.w[i] < 0.03 || world.outflow[i] < 0.02) continue
      const edge = x === 0 || z === 0 || x === N - 1 || z === N - 1
      let drop = 0
      if (!edge) {
        for (const [dx, dz] of DIRS) {
          const j = idx(x + dx, z + dz)
          drop = Math.max(drop, world.h[i] + world.w[i] - (world.h[j] + world.w[j]))
        }
      }
      if (edge || drop > 0.45) {
        falls.push({ x: x * CELL, z: z * CELL, y: world.h[i], edge, power: world.outflow[i] })
        if (falls.length > 28) {
          world.falls = falls
          return
        }
      }
    }
  }
  world.falls = falls
}

function refresh(world) {
  let channel = 0
  let trees = 0
  for (let i = 0; i < world.w.length; i++) if (world.w[i] > 0.03) channel++
  for (const p of world.plants) if (p.kind === 'tree') trees++
  world.stats.people = world.villagers.length
  world.stats.houses = world.houses.filter((h) => h.alive).length
  world.stats.trees = trees
  world.stats.channel = channel
}

export function step(world, dt) {
  dt = Math.max(0, Math.min(0.12, dt))
  const subs = dt > 0.05 ? 4 : 3
  for (let s = 0; s < subs; s++) waterSubstep(world)
  world._moistTick += dt
  if (world._moistTick > 0.18) {
    world._moistTick = 0
    diffuseMoisture(world)
  }
  grow(world, dt)
  world.settleIn -= dt
  const houseCap = levelDef(world.levelIndex || 0).kind === 'houses' ? 8 : 10
  if (world.settleIn <= 0 && world.houses.length < houseCap) {
    world.settleIn = world.settleEvery || 30
    trySettle(world)
  }
  checkHouses(world)
  updatePeople(world, dt)
  updateSheep(world, dt)
  updateMill(world)
  updateFalls(world)
  world._bridgeTick = (world._bridgeTick || 0) + dt
  if (world._bridgeTick > 0.6) {
    world._bridgeTick = 0
    scanBridges(world)
  }
  for (let i = world.dust.length - 1; i >= 0; i--) {
    world.dust[i].life -= dt
    if (world.dust[i].life <= 0) world.dust.splice(i, 1)
  }
  if (world.parched) {
    for (let i = 0; i < world.parched.length; i++) {
      if (world.parched[i] > 0) world.parched[i] = Math.max(0, world.parched[i] - dt)
    }
  }
  for (const list of [world.steam, world.drops]) {
    if (!list) continue
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].life -= dt
      if (list[i].life <= 0) list.splice(i, 1)
    }
  }
  world.time += dt
  world.simTime += dt
  refresh(world)
}

export function applyBrush(world, x, z, tool, radius, strength, dt) {
  const { ix, iz } = worldToCell(x, z)
  const r = Math.max(0.4, radius)
  const reach = Math.ceil(r / CELL) + 1
  const centerH = world.h[idx(ix, iz)]
  let changed = false
  for (let zz = iz - reach; zz <= iz + reach; zz++) {
    for (let xx = ix - reach; xx <= ix + reach; xx++) {
      if (!inb(xx, zz)) continue
      const d = Math.hypot(xx * CELL - x, zz * CELL - z)
      if (d > r) continue
      const fall = Math.cos((d / r) * Math.PI * 0.5) ** 1.35
      const i = idx(xx, zz)
      const power = strength * fall * dt
      if (tool === 'dig') {
        world.h[i] = Math.max(0.2, world.h[i] - power)
        changed = true
      } else if (tool === 'mound') {
        world.h[i] = Math.min(5.6, world.h[i] + power * 0.85)
        changed = true
      } else if (tool === 'smooth') {
        let acc = 0
        let n = 0
        for (const [dx, dz] of DIRS) {
          if (!inb(xx + dx, zz + dz)) continue
          acc += world.h[idx(xx + dx, zz + dz)]
          n++
        }
        if (n) world.h[i] = lerp(world.h[i], acc / n, clamp(power * 2.2, 0, 0.65))
        changed = true
      } else if (tool === 'plateau') {
        world.h[i] = lerp(world.h[i], centerH, clamp(power * 2.4, 0, 0.7))
        changed = true
      } else if (tool === 'rain') {
        world.w[i] = Math.min(1.15, world.w[i] + (0.055 + 0.04 * strength) * fall)
        world.moisture[i] = Math.min(1, world.moisture[i] + 0.55 * fall)
        if (fall > 0.45 && world.drops && world.drops.length < 70 && hash2(xx, zz, (world.simTime * 10) | 0) > 0.4) {
          world.drops.push({ x: xx * CELL, z: zz * CELL, life: 0.55 })
        }
        changed = true
      } else if (tool === 'sun') {
        const before = world.w[i]
        const gone = Math.min(before, before * (0.48 + 0.28 * strength) * fall + 0.02 * strength * fall)
        world.w[i] = before - gone
        world.moisture[i] *= 1 - 0.62 * fall
        world.wetTime[i] *= 1 - 0.45 * fall
        if (world.parched) world.parched[i] = Math.max(world.parched[i], 1.5 * fall)
        if (gone > 0.006 && world.steam && world.steam.length < 90) {
          world.steam.push({
            x: xx * CELL + (hash2(xx, zz, 2) - 0.5) * 0.3,
            z: zz * CELL + (hash2(xx, zz, 3) - 0.5) * 0.3,
            life: 1.6 + hash2(xx, zz, 4) * 0.6
          })
        }
        changed = true
      }
    }
  }
  if (changed && !world.replaying) {
    world.history.push({ t: world.simTime, tool, x, z, radius, strength, dt })
    if (world.history.length > 4000) world.history.shift()
  }
  if (changed) checkHouses(world)
  return changed
}

export function placeSpring(world, x, z) {
  const { ix, iz } = worldToCell(x, z)
  if (world.springs.some((s) => s.ix === ix && s.iz === iz)) return false
  const i = idx(ix, iz)
  const level = world.h[i] + 0.3
  for (let zz = iz - 3; zz <= iz + 3; zz++) {
    for (let xx = ix - 3; xx <= ix + 3; xx++) {
      if (!inb(xx, zz)) continue
      const d = Math.hypot(xx - ix, zz - iz) * CELL
      if (d > 1.7) continue
      const j = idx(xx, zz)
      const fall = Math.cos((d / 1.7) * Math.PI * 0.5) ** 1.2
      world.h[j] = Math.min(world.h[j], level - 0.04 - 0.2 * fall)
      const depth = level - 0.05 - world.h[j]
      if (depth > 0) world.w[j] = Math.max(world.w[j], depth)
      world.moisture[j] = Math.max(world.moisture[j], fall * 0.9)
    }
  }
  world.springs.push({ ix, iz, level })
  if (world.drops && world.drops.length < 80) {
    for (let k = 0; k < 8; k++) world.drops.push({ x: x + (k - 3.5) * 0.15, z: z, life: 0.7 })
  }
  if (!world.replaying) world.history.push({ t: world.simTime, tool: 'spring', x, z, radius: 0, strength: 0, dt: 0 })
  return true
}

export function snapshot(world) {
  return {
    h: new Float32Array(world.h),
    w: new Float32Array(world.w),
    springs: world.springs.map((s) => ({ ...s }))
  }
}

export function restore(world, snap) {
  world.h.set(snap.h)
  world.w.set(snap.w)
  world.springs = snap.springs.map((s) => ({ ...s }))
  world.moisture.fill(0)
  world.green.fill(0)
  world.wetTime.fill(0)
  world.wear.fill(0)
  world.plants = []
  world.houses = []
  world.villagers = []
  world.sheep = []
  world.bridges = []
  world.mill = null
  world.simTime = 0
  world.settleIn = 18
  seedOasis(world)
}

export function goalProgress(world) {
  const level = levelDef(world.levelIndex || 0)
  if (level.kind === 'pond') {
    const t = world.target
    if (!t) return 0
    let wet = 0
    let total = 0
    for (let z = t.iz - 4; z <= t.iz + 4; z++) {
      for (let x = t.ix - 4; x <= t.ix + 4; x++) {
        if (!inb(x, z)) continue
        if (Math.hypot(x - t.ix, z - t.iz) * CELL > t.r) continue
        total++
        if (world.w[idx(x, z)] > 0.04) wet++
      }
    }
    const arrive = wet / Math.max(1, total * 0.28)
    let near = 99
    for (let i = 0; i < world.w.length; i += 2) {
      if (world.w[i] < 0.04) continue
      const x = i % N
      const z = (i / N) | 0
      near = Math.min(near, Math.hypot(x - t.ix, z - t.iz) * CELL)
    }
    const approach = clamp(1 - near / (t.approach || 12), 0, 1) * 0.4
    return clamp(Math.max(arrive, approach), 0, 1)
  }
  if (level.kind === 'plants') {
    return clamp(world.plants.length / (level.count || 20), 0, 1)
  }
  if (level.kind === 'houses') {
    return clamp(world.houses.filter((h) => h.alive !== false).length / (level.count || 5), 0, 1)
  }
  if (level.kind === 'trees') {
    let trees = 0
    for (const p of world.plants) if (p.kind === 'tree') trees++
    return clamp(trees / (level.count || 8), 0, 1)
  }
  if (level.kind === 'mill') {
    if (world.mill) return 1
    let best = 0
    for (let i = 0; i < world.w.length; i += 3) {
      if (world.w[i] < 0.05) continue
      best = Math.max(best, Math.hypot(world.flowx[i], world.flowz[i]))
    }
    return clamp(best / 0.2, 0, 0.82)
  }
  if (level.kind === 'falls') {
    if (world.falls.some((f) => f.edge)) return 1
    let best = 0
    const mid = (N - 1) / 2
    for (let i = 0; i < world.w.length; i += 2) {
      if (world.w[i] < 0.04) continue
      const x = i % N
      const z = (i / N) | 0
      const edge = Math.min(x, z, N - 1 - x, N - 1 - z)
      const fromMid = Math.hypot(x - mid, z - mid)
      best = Math.max(best, fromMid / mid * (1 - edge / 8))
    }
    return clamp(best, 0, 0.9)
  }
  if (level.kind === 'grass') {
    let green = 0
    for (let i = 0; i < world.green.length; i++) if (world.green[i] > 0.45) green++
    return clamp(green / world.green.length / (level.count || 0.18), 0, 1)
  }
  return progressOf(world)
}

export function progressOf(world) {
  let green = 0
  for (let i = 0; i < world.green.length; i += 2) if (world.green[i] > 0.45) green++
  const g = green / (world.green.length / 2)
  const houses = world.houses.length / 8
  const trees = world.stats.trees / 18
  return clamp(g * 0.55 + houses * 0.3 + trees * 0.25, 0, 1)
}

export function nightAmount(world) {
  const t = timeOfDay(world)
  if (t < 0.06) return 1
  if (t < 0.11) return 1 - (t - 0.06) / 0.05
  if (t < 0.86) return 0
  if (t < 0.92) return (t - 0.86) / 0.06
  return 1
}

export function isNight(world) {
  return nightAmount(world) > 0.55
}

export function timeOfDay(world) {
  return (world.time % DAY) / DAY
}
