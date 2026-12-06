import { COLS, ROWS, DAY_LEN, NAMES } from './data.js'
import { fbm, hash2, mulberry32 } from './rng.js'

const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

const GOAL_CHECKS = {
  ruscello: (g) => g.stats.channel >= 6,
  verde: (g) => g.stats.trees >= 8,
  vicini: (g) => g.houses.some((h) => h.progress >= 1),
  sentiero: (g) => g.houses.length >= 2 && g.stats.pathCells > 5,
  orto: (g) => g.stats.ripeGardens >= 1,
  ponte: (g) => g.stats.bridgeCrossings >= 1,
  mulino: (g) => g.objects.some((o) => o.type === 'mill' && o.active),
  dieci: (g) => g.villagers.length >= 10,
  oasi: (g) => g.stats.oasis,
  sera: (g) => g.stats.lanternNight,
  barca: (g) => g.villagers.some((v) => v.state === 'boat'),
  anno: (g) => g.seasonsSeen >= 15
}

function smoothstep(t) {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

export function idx(x, y) {
  return y * COLS + x
}

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < COLS && y < ROWS
}

function emit(game, name, data) {
  game.events.push({ name, data })
  if (game.events.length > 24) game.events.shift()
}

export function createValley(seed = 1) {
  const n = COLS * ROWS
  const elev = new Float32Array(n)
  const rng = mulberry32(seed)

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const nx = x / (COLS - 1)
      const ny = y / (ROWS - 1)
      const edge = Math.pow(Math.abs(nx - 0.5) * 2, 1.62)
      const slope = (1 - ny) * 0.085
      const soft = (fbm(x * 0.16, y * 0.16, seed) - 0.5) * 0.05
      const ridge = (fbm(x * 0.05 + 8, y * 0.05, seed + 17) - 0.5) * 0.03
      const meander = Math.sin(ny * 5.2 + soft * 8) * 0.018 * (1 - edge)
      let e = 0.5 + edge * 0.42 + slope + soft + ridge + meander
      if (hash2(x, y, seed + 3) > 0.972 && edge > 0.45) e += 0.08
      elev[idx(x, y)] = Math.max(0.18, Math.min(0.99, e))
    }
  }

  let bestI = idx(Math.floor(COLS / 2), 5)
  let bestScore = Infinity
  for (let y = 4; y <= Math.floor(ROWS * 0.22); y++) {
    for (let x = Math.floor(COLS * 0.34); x <= Math.floor(COLS * 0.66); x++) {
      const i = idx(x, y)
      const dx = x / (COLS - 1) - 0.5
      const score = elev[i] + Math.abs(dx) * 0.35
      if (score < bestScore) {
        bestScore = score
        bestI = i
      }
    }
  }
  const sx = bestI % COLS
  const sy = (bestI - sx) / COLS

  let ground = 0
  let count = 0
  for (let y = sy - 1; y <= sy + 1; y++) {
    for (let x = sx - 1; x <= sx + 1; x++) {
      if (!inBounds(x, y)) continue
      ground += elev[idx(x, y)]
      count++
    }
  }
  ground /= count
  const floor = ground - 0.22
  const surface = ground - 0.1

  for (let y = sy - 5; y <= sy + 5; y++) {
    for (let x = sx - 5; x <= sx + 5; x++) {
      if (!inBounds(x, y)) continue
      const d = Math.hypot(x - sx, y - sy)
      const i = idx(x, y)
      if (d <= 2.25) {
        const t = smoothstep(d / 2.25)
        elev[i] = Math.min(elev[i], floor + (ground - floor) * t)
      } else if (d <= 4.15) {
        elev[i] = Math.max(elev[i], ground + 0.02)
      }
    }
  }

  const solid = new Uint8Array(n)
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1) solid[idx(x, y)] = 1
    }
  }
  // Crinale invisibile a nord: il ruscello, arrivando in fondo, separa le due rive.
  for (let y = 0; y < sy; y++) {
    if (sy - y <= 2.25) continue
    solid[idx(sx, y)] = 1
  }

  const original = new Float32Array(elev)
  const water = new Float32Array(n)
  const shown = new Float32Array(n)
  const springMask = new Uint8Array(n)
  for (let y = sy - 3; y <= sy + 3; y++) {
    for (let x = sx - 3; x <= sx + 3; x++) {
      if (!inBounds(x, y)) continue
      const d = Math.hypot(x - sx, y - sy)
      const i = idx(x, y)
      if (d <= 2.4) springMask[i] = 1
      if (elev[i] < surface - 0.004) {
        water[i] = surface - elev[i]
        shown[i] = water[i]
      }
    }
  }

  const plant = new Uint8Array(n)
  const candidates = []
  for (let i = 0; i < n; i++) {
    const x = i % COLS
    const y = (i - x) / COLS
    if (springMask[i]) continue
    if (elev[i] > 0.9) continue
    if (hash2(x, y, seed + 11) < 0.3) candidates.push(i)
  }
  candidates.sort((a, b) => hash2(a, 3, seed + 5) - hash2(b, 3, seed + 5))
  for (const i of candidates) {
    const x = i % COLS
    const y = (i - x) / COLS
    let crowded = false
    for (let dy = -2; dy <= 2 && !crowded; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (!inBounds(x + dx, y + dy)) continue
        const j = idx(x + dx, y + dy)
        if (plant[j] === 1 || plant[j] === 2) crowded = true
      }
    }
    if (crowded) continue
    plant[i] = original[i] > 0.74 ? 2 : 1
  }
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const i = idx(x, y)
      if (plant[i] || springMask[i] || elev[i] > 0.88) continue
      if (hash2(x, y, seed + 21) > 0.22) continue
      let nearTree = false
      for (const [dx, dy] of DIRS8) {
        if (!inBounds(x + dx, y + dy)) continue
        const p = plant[idx(x + dx, y + dy)]
        if (p === 1 || p === 2) nearTree = true
      }
      if (!nearTree) plant[i] = 3
    }
  }

  const game = {
    seed,
    cols: COLS,
    rows: ROWS,
    elev,
    original,
    water,
    shown,
    springMask,
    solid,
    moisture: new Float32Array(n),
    green: new Float32Array(n),
    growth: new Float32Array(n),
    plant,
    garden: new Float32Array(n),
    path: new Uint8Array(n),
    flowx: new Float32Array(n),
    flowy: new Float32Array(n),
    _buf: new Float32Array(n),
    spring: { x: sx, y: sy, i: bestI, surface, ground },
    objects: [],
    houses: [],
    villagers: [],
    ducks: [],
    nextId: 1,
    namesUsed: [],
    clock: 0.22 * DAY_LEN,
    seasonsSeen: 1,
    goals: {},
    didDig: false,
    undo: [],
    events: [],
    rng,
    settlerTimer: 3,
    pathDirty: false,
    stats: emptyStats(),
    bridgeCrossings: 0
  }
  seedSpringGreen(game)
  refreshStats(game)
  return game
}

function emptyStats() {
  return {
    channel: 0,
    trees: 0,
    grass: 0,
    pathCells: 0,
    ripeGardens: 0,
    oasis: false,
    lanternNight: false,
    bridgeCrossings: 0,
    people: 0,
    houses: 0
  }
}

function seedSpringGreen(game) {
  const { x: sx, y: sy } = game.spring
  for (let y = sy - 3; y <= sy + 3; y++) {
    for (let x = sx - 3; x <= sx + 3; x++) {
      if (!inBounds(x, y)) continue
      const d = Math.hypot(x - sx, y - sy)
      const i = idx(x, y)
      if (game.water[i] > 0.02) continue
      if (d < 3.4) {
        game.moisture[i] = Math.max(game.moisture[i], (1 - d / 3.4) * 0.85)
        game.green[i] = Math.max(game.green[i], (1 - d / 3.1) * 0.55)
      }
    }
  }
}

export function timeOfDay(game) {
  return (game.clock % DAY_LEN) / DAY_LEN
}

export function seasonIndex(game) {
  const day = Math.floor(game.clock / DAY_LEN)
  return day % 12 < 3 ? 0 : day % 12 < 6 ? 1 : day % 12 < 9 ? 2 : 3
}

export function dayNumber(game) {
  return Math.floor(game.clock / DAY_LEN) + 1
}

export function phaseOf(t) {
  if (t < 0.05 || t >= 0.74) return 'night'
  if (t < 0.13) return 'dawn'
  if (t < 0.6) return 'day'
  return 'dusk'
}

export function isDark(game) {
  const phase = phaseOf(timeOfDay(game))
  return phase === 'night' || phase === 'dusk'
}

function carveOf(game, i) {
  return game.original[i] - game.elev[i]
}

export function digCell(game, x, y, power = 1) {
  if (!inBounds(x, y)) return null
  const i = idx(x, y)
  const already = carveOf(game, i)
  const add = (already < 0.1 ? 0.17 : 0.05) * power
  const cut = Math.min(0.32, already + add)
  if (cut <= already + 0.004) return null
  const prev = { i, elev: game.elev[i], water: game.water[i] }
  game.elev[i] = game.original[i] - cut
  game.didDig = true
  return prev
}

export function fillCell(game, x, y, power = 1) {
  if (!inBounds(x, y)) return null
  const i = idx(x, y)
  const gap = game.original[i] - game.elev[i]
  if (gap < 0.008 && game.water[i] < 0.02) return null
  const prev = { i, elev: game.elev[i], water: game.water[i], shown: game.shown[i] }
  const restore = Math.max(gap * Math.min(1, power), power > 0.4 ? gap : 0)
  game.elev[i] = Math.min(game.original[i], game.elev[i] + restore)
  game.water[i] *= 0.15
  game.shown[i] = game.water[i]
  return prev
}

function cellsOnSegment(x0, y0, x1, y1, visit) {
  const dist = Math.hypot(x1 - x0, y1 - y0)
  const steps = Math.max(1, Math.ceil(dist * 3))
  let last = -1
  for (let s = 0; s <= steps; s++) {
    const t = s / steps
    const x = Math.floor(x0 + (x1 - x0) * t)
    const y = Math.floor(y0 + (y1 - y0) * t)
    const key = y * COLS + x
    if (key !== last) {
      visit(x, y)
      last = key
    }
  }
}

export function paintSegment(game, x0, y0, x1, y1, mode, bucket = null) {
  const changes = []
  const seen = new Set()
  cellsOnSegment(x0, y0, x1, y1, (x, y) => {
    if (mode === 'fill') {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx * dx + dy * dy > 2) continue
          const c = fillCell(game, x + dx, y + dy, dx === 0 && dy === 0 ? 1 : 0.65)
          if (c && !seen.has(c.i)) {
            seen.add(c.i)
            changes.push(c)
          }
        }
      }
    } else {
      const c = digCell(game, x, y, 1)
      if (c && !seen.has(c.i)) {
        seen.add(c.i)
        changes.push(c)
      }
    }
  })
  if (bucket) {
    const have = new Set(bucket.map((cell) => cell.i))
    for (const change of changes) {
      if (!have.has(change.i)) bucket.push(change)
    }
  } else if (changes.length) {
    pushUndo(game, { type: 'stroke', cells: changes })
  }
  return changes
}

export function pushUndo(game, entry) {
  game.undo.push(entry)
  if (game.undo.length > 25) game.undo.shift()
}

export function undo(game) {
  const entry = game.undo.pop()
  if (!entry) return false
  if (entry.type === 'stroke') {
    for (const c of entry.cells) {
      game.elev[c.i] = c.elev
      game.water[c.i] = c.water
      game.shown[c.i] = c.shown != null ? c.shown : c.water
    }
  } else if (entry.type === 'place') {
    game.objects = game.objects.filter((o) => o.id !== entry.obj.id)
    game.pathDirty = true
  } else if (entry.type === 'remove') {
    game.objects.push(entry.obj)
    game.pathDirty = true
  }
  return true
}

function canEnter(game, i, j, surface) {
  const nCarve = carveOf(game, j)
  const myCarve = carveOf(game, i)
  if (nCarve >= 0.05) return true
  if (game.springMask[i] && game.springMask[j] && game.elev[j] <= game.elev[i] + 0.004) return true
  if (myCarve < 0.05 && !game.springMask[i] && game.elev[j] <= game.elev[i] + 0.002 && nCarve < 0.05) return true
  if (surface > game.elev[j] + 0.045) return true
  return false
}

export function stepWater(game, dt) {
  const subDt = 0.016
  const steps = Math.max(1, Math.min(8, Math.round(dt / subDt)))
  const { water, elev, spring, cols, rows } = game
  const n = cols * rows
  const dst = game._buf

  for (let s = 0; s < steps; s++) {
    const need = spring.surface - elev[spring.i]
    if (need > 0 && water[spring.i] < need) water[spring.i] = need

    dst.fill(0)
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x
        let d = water[i]
        if (d < 0.0006) continue
        const carved = carveOf(game, i) >= 0.05
        const protectedCell = game.springMask[i] === 1
        if (!protectedCell && !carved) d *= 0.86
        if (d > 0.24 && i !== spring.i) d -= (d - 0.24) * 0.4
        if (d < 0.0006) continue

        const surface = elev[i] + d
        let sum = 0
        const ns = []
        for (let k = 0; k < 8; k++) {
          const nx = x + DIRS8[k][0]
          const ny = y + DIRS8[k][1]
          if (!inBounds(nx, ny)) continue
          const j = ny * cols + nx
          const drop = surface - (elev[j] + water[j])
          if (drop <= 0.0018) continue
          if (!canEnter(game, i, j, surface)) continue
          const diag = DIRS8[k][0] !== 0 && DIRS8[k][1] !== 0 ? 0.72 : 1
          const carveBoost = carveOf(game, j) >= 0.05 ? 1.45 : 0.7
          const w = drop * diag * carveBoost
          ns.push(j, w)
          sum += w
        }

        let sink = 0
        if ((x === 0 || y === 0 || x === cols - 1 || y === rows - 1) && (carved || d > 0.03)) {
          sink = d * 0.62
        }

        if (sum <= 0 && sink <= 0) {
          dst[i] += d
          continue
        }
        const afterSink = Math.max(0, d - sink)
        const send = sum > 0 ? afterSink * 0.72 : 0
        dst[i] += afterSink - send
        if (sum > 0) {
          for (let k = 0; k < ns.length; k += 2) {
            dst[ns[k]] += send * (ns[k + 1] / sum)
          }
        }
      }
    }
    water.set(dst)
    const refill = spring.surface - elev[spring.i]
    if (refill > 0 && water[spring.i] < refill) water[spring.i] = refill
    for (let i = 0; i < n; i++) {
      if (water[i] < 0.0005) water[i] = 0
      else if (water[i] > 0.42) water[i] = 0.42
    }
  }

  const lerp = 1 - Math.exp(-2.6 * dt)
  const shown = game.shown
  for (let i = 0; i < n; i++) shown[i] += (water[i] - shown[i]) * lerp

  const fx = game.flowx
  const fy = game.flowy
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x
      if (shown[i] < 0.02) {
        fx[i] *= 0.8
        fy[i] *= 0.8
        continue
      }
      let best = 0.002
      let bx = 0
      let by = 0
      const surface = elev[i] + water[i]
      for (let k = 0; k < 8; k++) {
        const nx = x + DIRS8[k][0]
        const ny = y + DIRS8[k][1]
        if (!inBounds(nx, ny)) continue
        const j = idx(nx, ny)
        const drop = surface - (elev[j] + water[j])
        if (drop > best && canEnter(game, i, j, surface)) {
          best = drop
          bx = DIRS8[k][0]
          by = DIRS8[k][1]
        }
      }
      if (bx || by) {
        const len = Math.hypot(bx, by)
        fx[i] = fx[i] * 0.72 + (bx / len) * 0.28
        fy[i] = fy[i] * 0.72 + (by / len) * 0.28
      } else {
        fx[i] *= 0.86
        fy[i] *= 0.86
      }
    }
  }
}

function wellMoisture(game, x, y) {
  let m = 0
  for (const o of game.objects) {
    if (o.type !== 'well') continue
    const d = Math.hypot(o.x + 0.5 - x, o.y + 0.5 - y)
    if (d < 5.2) m = Math.max(m, (1 - d / 5.2) * 0.98)
  }
  return m
}

function hiveBoost(game, x, y) {
  let b = 1
  for (const o of game.objects) {
    if (o.type !== 'hive') continue
    const d = Math.hypot(o.x + 0.5 - x, o.y + 0.5 - y)
    if (d < 4.6) b = Math.max(b, 1.45)
  }
  return b
}

export function stepNature(game, dt) {
  const season = seasonIndex(game)
  const growMul = [1.2, 1, 0.62, 0.28][season]
  const { cols, rows, shown, moisture, green, growth, plant } = game

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = idx(x, y)
      let target = 0
      if (shown[i] > 0.03) target = 1
      else {
        let best = wellMoisture(game, x + 0.5, y + 0.5)
        const r = 3
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (!dx && !dy) continue
            const nx = x + dx
            const ny = y + dy
            if (!inBounds(nx, ny)) continue
            const j = idx(nx, ny)
            if (shown[j] <= 0.03) continue
            const dist = Math.hypot(dx, dy)
            if (dist > 3.25) continue
            best = Math.max(best, 1 - dist / 3.25)
          }
        }
        target = best
      }
      moisture[i] += (target - moisture[i]) * Math.min(1, dt * 0.85)

      const wet = shown[i] > 0.045
      const carved = carveOf(game, i) > 0.1
      if (wet || carved) {
        green[i] = Math.max(0, green[i] - dt * 0.35)
        if (carved && growth[i] < 0.85) growth[i] = Math.max(0, growth[i] - dt * 0.4)
        continue
      }
      const boost = hiveBoost(game, x + 0.5, y + 0.5)
      if (moisture[i] > 0.2) {
        green[i] = Math.min(1, green[i] + dt * 0.28 * growMul * boost * (0.45 + moisture[i]))
      } else {
        green[i] = Math.max(0, green[i] - dt * 0.04)
      }
      if (plant[i] && moisture[i] > 0.42 && green[i] > 0.28) {
        const rate = (plant[i] === 3 ? 0.11 : 0.09) * growMul * boost
        growth[i] = Math.min(1, growth[i] + dt * rate)
      }

      if (game.garden[i] > 0) {
        if (moisture[i] > 0.32 && season !== 3) game.garden[i] = Math.min(1, game.garden[i] + dt / 28)
        else if (season === 3) game.garden[i] = Math.max(0.12, game.garden[i] - dt / 70)
        if (wet) game.garden[i] = 0
      }
    }
  }
}

function objectAt(game, x, y, type) {
  return game.objects.find((o) => {
    if (type && o.type !== type) return false
    if (o.type === 'bridge') return o.spans.some((s) => s.x === x && s.y === y)
    return Math.round(o.x) === x && Math.round(o.y) === y
  })
}

export function cellHasBridge(game, x, y) {
  return game.objects.some((o) => o.type === 'bridge' && o.spans.some((s) => s.x === x && s.y === y))
}

export function isWalkable(game, x, y) {
  if (!inBounds(x, y)) return false
  if (cellHasBridge(game, x, y)) return true
  const i = idx(x, y)
  if (game.solid[i]) return false
  if (game.water[i] > 0.045) return false
  if (game.elev[i] > 0.9) return false
  return true
}

function occupancy(game) {
  const occ = new Uint8Array(COLS * ROWS)
  for (const h of game.houses) {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        if (inBounds(h.x + dx, h.y + dy)) occ[idx(h.x + dx, h.y + dy)] = 1
      }
    }
  }
  for (const o of game.objects) {
    if (o.type === 'bridge') {
      for (const s of o.spans) if (inBounds(s.x, s.y)) occ[idx(s.x, s.y)] = 2
      continue
    }
    const x = Math.round(o.x)
    const y = Math.round(o.y)
    if (inBounds(x, y)) occ[idx(x, y)] = 1
  }
  return occ
}

export function findPath(game, x0, y0, x1, y1) {
  if (!inBounds(x0, y0) || !inBounds(x1, y1)) return null
  if (!isWalkable(game, x0, y0) || !isWalkable(game, x1, y1)) return null
  const n = COLS * ROWS
  const prev = new Int32Array(n).fill(-1)
  const qx = [x0]
  const qy = [y0]
  prev[idx(x0, y0)] = idx(x0, y0)
  for (let head = 0; head < qx.length; head++) {
    const x = qx[head]
    const y = qy[head]
    if (x === x1 && y === y1) break
    if (head > 900) return null
    for (const [dx, dy] of DIRS4) {
      const nx = x + dx
      const ny = y + dy
      if (!isWalkable(game, nx, ny)) continue
      const j = idx(nx, ny)
      if (prev[j] !== -1) continue
      prev[j] = idx(x, y)
      qx.push(nx)
      qy.push(ny)
    }
  }
  const end = idx(x1, y1)
  if (prev[end] === -1) return null
  const path = []
  let cur = end
  const guard = new Set()
  while (cur !== idx(x0, y0)) {
    if (guard.has(cur)) return null
    guard.add(cur)
    const x = cur % COLS
    const y = (cur - x) / COLS
    path.push({ x, y })
    cur = prev[cur]
  }
  path.push({ x: x0, y: y0 })
  path.reverse()
  return path
}

function homeMask(game) {
  const comp = new Int16Array(COLS * ROWS).fill(-1)
  const qx = []
  const qy = []
  const { x: sx, y: sy } = game.spring
  for (let y = sy - 3; y <= sy + 3; y++) {
    for (let x = sx - 3; x <= sx + 3; x++) {
      if (isWalkable(game, x, y)) {
        comp[idx(x, y)] = 1
        qx.push(x)
        qy.push(y)
      }
    }
  }
  for (let head = 0; head < qx.length; head++) {
    const x = qx[head]
    const y = qy[head]
    for (const [dx, dy] of DIRS4) {
      const nx = x + dx
      const ny = y + dy
      if (!isWalkable(game, nx, ny)) continue
      const j = idx(nx, ny)
      if (comp[j] !== -1) continue
      comp[j] = 1
      qx.push(nx)
      qy.push(ny)
    }
  }
  return comp
}

function housingCap(game) {
  let cap = 3 + Math.floor(game.stats.trees / 6)
  if (game.objects.some((o) => o.type === 'mill' && o.active)) cap += 3
  if (game.objects.some((o) => o.type === 'bridge')) cap += 2
  if (game.objects.some((o) => o.type === 'well')) cap += 1
  return Math.min(12, cap)
}

function findHousePlot(game) {
  const comp = homeMask(game)
  const occ = occupancy(game)
  const picks = []
  for (let y = 1; y < ROWS - 3; y++) {
    for (let x = 1; x < COLS - 3; x++) {
      let ok = true
      let moist = 0
      let shore = 0
      for (let dy = 0; dy < 2 && ok; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const i = idx(x + dx, y + dy)
          if (comp[i] !== 1 || occ[i] || game.water[i] > 0.04 || carveOf(game, i) > 0.1 || game.elev[i] > 0.8) {
            ok = false
            break
          }
          if (game.moisture[i] < 0.36 || game.green[i] < 0.22) ok = false
          moist += game.moisture[i]
          for (const [nx, ny] of DIRS4) {
            const xx = x + dx + nx
            const yy = y + dy + ny
            if (inBounds(xx, yy) && game.water[idx(xx, yy)] > 0.04) shore++
          }
        }
      }
      if (!ok || shore < 1) continue
      const cx = x + 1
      const cy = y + 1
      let spaced = true
      for (const h of game.houses) {
        if (Math.hypot(h.x + 1 - cx, h.y + 1 - cy) < 5.1) spaced = false
      }
      if (!spaced) continue
      let nearMill = 0
      for (const o of game.objects) {
        if (o.type === 'mill' && Math.hypot(o.x + 0.5 - cx, o.y + 0.5 - cy) < 6) nearMill = 1.2
      }
      const score = moist + shore * 0.35 + nearMill + game.rng() * 0.4
      picks.push({ x, y, score })
    }
  }
  if (!picks.length) return null
  picks.sort((a, b) => b.score - a.score)
  const pool = picks.slice(0, Math.min(4, picks.length))
  return pool[Math.floor(game.rng() * pool.length)]
}

function takeName(game) {
  const free = NAMES.filter((name) => !game.namesUsed.includes(name))
  const name = free.length ? free[Math.floor(game.rng() * free.length)] : `Ospite ${game.nextId}`
  game.namesUsed.push(name)
  return name
}

const HAIR = ['#3a2a22', '#6b4226', '#1f1a17', '#c4a15a', '#8a5a3a', '#4d3428', '#d7c4a8']
const SHIRTS = ['#c4543c', '#3d7a8c', '#d7a13a', '#6e8f54', '#8d4f73', '#c47a4a', '#4f6d8a', '#efe6d4']
const ROOFS = ['#c24b38', '#a63d32', '#d4654a', '#8e3b34', '#b85a3e']
const WALLS = ['#f6ead4', '#f3e0c4', '#efe2c8', '#f7f1e4', '#e7d3b4']

function spawnHouse(game, plot) {
  const people = game.houses.length === 0 ? 2 : 1 + (game.rng() < 0.55 ? 1 : 0)
  const house = {
    id: game.nextId++,
    x: plot.x,
    y: plot.y,
    progress: 0,
    celebrated: false,
    roof: ROOFS[Math.floor(game.rng() * ROOFS.length)],
    wall: WALLS[Math.floor(game.rng() * WALLS.length)],
    variant: Math.floor(game.rng() * 3)
  }
  game.houses.push(house)
  for (let p = 0; p < people; p++) {
    const villager = {
      id: game.nextId++,
      name: takeName(game),
      houseId: house.id,
      x: plot.x + 0.4 + game.rng() * 1.2,
      y: plot.y + 1.4 + game.rng() * 0.4,
      state: 'build',
      timer: 2 + game.rng() * 2,
      path: null,
      pathI: 0,
      hair: HAIR[Math.floor(game.rng() * HAIR.length)],
      shirt: SHIRTS[Math.floor(game.rng() * SHIRTS.length)],
      dir: game.rng() < 0.5 ? -1 : 1,
      moving: false,
      fade: 0,
      withName: '',
      goalKey: ''
    }
    game.villagers.push(villager)
  }
  emit(game, 'arrive', { x: plot.x + 1, y: plot.y + 1 })
  game.pathDirty = true
}

function plantGardens(game, house) {
  const spots = []
  for (let y = house.y - 1; y <= house.y + 2; y++) {
    for (let x = house.x - 1; x <= house.x + 2; x++) {
      if (!inBounds(x, y)) continue
      if (x >= house.x && x < house.x + 2 && y >= house.y && y < house.y + 2) continue
      if (!isWalkable(game, x, y)) continue
      const i = idx(x, y)
      if (game.path[i] || game.garden[i] > 0) continue
      if (game.moisture[i] < 0.34) continue
      spots.push({ i, m: game.moisture[i] })
    }
  }
  spots.sort((a, b) => b.m - a.m)
  for (const spot of spots.slice(0, 3)) game.garden[spot.i] = 0.08
}

function rebuildPaths(game) {
  game.path.fill(0)
  const doors = []
  for (const h of game.houses) {
    const x = h.x
    const y = Math.min(ROWS - 1, h.y + 2)
    const spot = isWalkable(game, h.x, h.y + 1) ? { x: h.x, y: h.y + 1 } : isWalkable(game, x, y) ? { x, y } : null
    if (spot) doors.push(spot)
  }
  for (const o of game.objects) {
    if (o.type !== 'mill' && o.type !== 'well' && o.type !== 'bridge') continue
    const x = o.type === 'bridge' ? o.spans[0].x : Math.round(o.x)
    const y = o.type === 'bridge' ? o.spans[0].y : Math.round(o.y)
    for (const [dx, dy] of DIRS4) {
      if (isWalkable(game, x + dx, y + dy) && !cellHasBridge(game, x + dx, y + dy)) {
        doors.push({ x: x + dx, y: y + dy })
        break
      }
    }
  }
  if (doors.length >= 2) {
    const used = new Set([0])
    while (used.size < doors.length) {
      let best = null
      for (const i of used) {
        for (let j = 0; j < doors.length; j++) {
          if (used.has(j)) continue
          const path = findPath(game, doors[i].x, doors[i].y, doors[j].x, doors[j].y)
          if (path && (!best || path.length < best.path.length)) best = { j, path }
        }
      }
      if (!best) break
      used.add(best.j)
      for (const c of best.path) {
        if (!cellHasBridge(game, c.x, c.y)) game.path[idx(c.x, c.y)] = 1
      }
    }
  }
  game.pathDirty = false
}

function houseById(game, id) {
  return game.houses.find((h) => h.id === id)
}

function nearestObj(game, x, y, type) {
  let best = null
  let bestD = 8
  for (const o of game.objects) {
    if (o.type !== type) continue
    const ox = o.type === 'bridge' ? o.spans[0].x + 0.5 : o.x + 0.5
    const oy = o.type === 'bridge' ? o.spans[0].y + 0.5 : o.y + 0.5
    const d = Math.hypot(ox - x, oy - y)
    if (d < bestD) {
      bestD = d
      best = o
    }
  }
  return best
}

function nearestShore(game, x, y) {
  let best = null
  let bestD = 10
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const nx = Math.round(x + dx)
      const ny = Math.round(y + dy)
      if (!isWalkable(game, nx, ny)) continue
      let waterNear = false
      for (const [sx, sy] of DIRS4) {
        if (inBounds(nx + sx, ny + sy) && game.water[idx(nx + sx, ny + sy)] > 0.05) waterNear = true
      }
      if (!waterNear) continue
      const d = Math.hypot(nx + 0.5 - x, ny + 0.5 - y)
      if (d < bestD) {
        bestD = d
        best = { x: nx, y: ny }
      }
    }
  }
  return best
}

function chooseActivity(game, v) {
  const house = houseById(game, v.houseId)
  const dark = isDark(game)
  const lantern = nearestObj(game, v.x, v.y, 'lantern')
  const nearLight = lantern && Math.hypot(lantern.x + 0.5 - v.x, lantern.y + 0.5 - v.y) < 4.2
  if (house && house.progress < 1) {
    v.state = 'build'
    v.timer = 2.4
    setGoal(game, v, house.x + Math.floor(game.rng() * 2), house.y + 1)
    return
  }
  if (dark && !nearLight && house) {
    v.state = 'sleep'
    v.timer = 7 + game.rng() * 6
    setGoal(game, v, house.x, Math.min(ROWS - 1, house.y + 1))
    return
  }
  const options = ['walk', 'watch', 'flower']
  if (game.garden.some((g) => g > 0.2)) options.push('garden', 'garden')
  if (nearestObj(game, v.x, v.y, 'chickens')) options.push('feed')
  if (nearestObj(game, v.x, v.y, 'sheep')) options.push('sheep')
  if (nearestObj(game, v.x, v.y, 'bench')) options.push('sit')
  if (nearestObj(game, v.x, v.y, 'boat')) options.push('boat')
  if (game.objects.some((o) => o.type === 'mill' && o.active)) options.push('mill')
  if (nearestShore(game, v.x, v.y)) options.push('fish')
  if (dark && lantern) options.push('lantern')
  const other = game.villagers.find((o) => o.id !== v.id && o.state !== 'sleep' && o.state !== 'boat')
  if (other && game.rng() < 0.35) options.push('chat')
  v.state = options[Math.floor(game.rng() * options.length)]
  v.timer = 4 + game.rng() * 5
  v.withName = ''

  if (v.state === 'garden') {
    let spot = null
    for (let i = 0; i < game.garden.length; i++) {
      if (game.garden[i] > 0.15 && game.rng() < 0.35) {
        spot = { x: i % COLS, y: Math.floor(i / COLS) }
        break
      }
    }
    if (!spot) {
      for (let i = 0; i < game.garden.length; i++) {
        if (game.garden[i] > 0) {
          spot = { x: i % COLS, y: Math.floor(i / COLS) }
          break
        }
      }
    }
    if (spot) setGoal(game, v, spot.x, spot.y)
    else v.state = 'walk'
  }
  if (v.state === 'feed') {
    const o = nearestObj(game, v.x, v.y, 'chickens')
    if (o) setGoal(game, v, Math.round(o.x), Math.round(o.y))
  } else if (v.state === 'sheep') {
    const o = nearestObj(game, v.x, v.y, 'sheep')
    if (o) setGoal(game, v, Math.round(o.x), Math.round(o.y))
  } else if (v.state === 'sit') {
    const o = nearestObj(game, v.x, v.y, 'bench')
    if (o) setGoal(game, v, Math.round(o.x), Math.round(o.y))
  } else if (v.state === 'boat') {
    const o = nearestObj(game, v.x, v.y, 'boat')
    if (o) {
      const shore = nearestShore(game, o.x + 0.5, o.y + 0.5) || nearestShore(game, v.x, v.y)
      if (shore) setGoal(game, v, shore.x, shore.y)
    }
  } else if (v.state === 'mill') {
    const o = game.objects.find((obj) => obj.type === 'mill' && obj.active)
    if (o) {
      const shore = nearestShore(game, o.x + 0.5, o.y + 0.5)
      if (shore) setGoal(game, v, shore.x, shore.y)
    }
  } else if (v.state === 'fish' || v.state === 'watch') {
    const shore = nearestShore(game, v.x, v.y)
    if (shore) setGoal(game, v, shore.x, shore.y)
  } else if (v.state === 'lantern') {
    const o = nearestObj(game, v.x, v.y, 'lantern')
    if (o) setGoal(game, v, Math.round(o.x), Math.round(o.y))
  } else if (v.state === 'flower') {
    setGoal(game, v, Math.max(0, Math.min(COLS - 1, Math.round(v.x + (game.rng() - 0.4) * 4))), Math.max(0, Math.min(ROWS - 1, Math.round(v.y + (game.rng() - 0.5) * 3))))
  } else if (v.state === 'chat' && other) {
    v.withName = other.name
    other.withName = v.name
    const mx = Math.round((v.x + other.x) / 2)
    const my = Math.round((v.y + other.y) / 2)
    setGoal(game, v, mx, my)
  } else if (v.state === 'walk' && house) {
    const tx = Math.max(1, Math.min(COLS - 2, house.x + Math.floor(game.rng() * 7) - 2))
    const ty = Math.max(1, Math.min(ROWS - 2, house.y + Math.floor(game.rng() * 6) - 1))
    setGoal(game, v, tx, ty)
  }
}

function setGoal(game, v, x, y) {
  let tx = Math.max(0, Math.min(COLS - 1, x))
  let ty = Math.max(0, Math.min(ROWS - 1, y))
  if (!isWalkable(game, tx, ty)) {
    let found = null
    for (const [dx, dy] of DIRS8) {
      if (isWalkable(game, tx + dx, ty + dy)) {
        found = { x: tx + dx, y: ty + dy }
        break
      }
    }
    if (!found) return
    tx = found.x
    ty = found.y
  }
  const sx = Math.max(0, Math.min(COLS - 1, Math.floor(v.x)))
  const sy = Math.max(0, Math.min(ROWS - 1, Math.floor(v.y)))
  const start = isWalkable(game, sx, sy) ? { x: sx, y: sy } : null
  if (!start) {
    v.path = [{ x: tx, y: ty }]
    v.pathI = 0
    return
  }
  const key = `${start.x},${start.y}->${tx},${ty}`
  if (key === v.goalKey && v.path) return
  v.goalKey = key
  v.path = findPath(game, start.x, start.y, tx, ty)
  v.pathI = 0
}

function moveVillager(game, v, dt) {
  v.fade = Math.min(1, v.fade + dt * 0.8)
  if (!v.path || v.pathI >= v.path.length) {
    v.moving = false
    return
  }
  const target = v.path[v.pathI]
  const dx = target.x + 0.5 - v.x
  const dy = target.y + 0.5 - v.y
  const dist = Math.hypot(dx, dy)
  if (dist < 0.08) {
    v.pathI++
    if (cellHasBridge(game, target.x, target.y)) {
      v.crossed = v.crossed || {}
      const key = `${target.x},${target.y}`
      if (!v.crossed[key]) {
        v.crossed[key] = true
        game.bridgeCrossings++
      }
    }
    return
  }
  const step = Math.min(dist, dt * 1.25)
  v.x += (dx / dist) * step
  v.y += (dy / dist) * step
  v.moving = dist > 0.12
  if (Math.abs(dx) > 0.05) v.dir = Math.sign(dx)
}

function updateDucks(game, dt) {
  if (game.ducks.length < 3 && game.rng() < dt * 0.12) {
    const spots = []
    for (let i = 0; i < game.water.length; i++) {
      if (game.water[i] > 0.08 && !game.springMask[i] && carveOf(game, i) > 0.05) spots.push(i)
    }
    if (spots.length) {
      const i = spots[Math.floor(game.rng() * spots.length)]
      game.ducks.push({ x: (i % COLS) + 0.5, y: Math.floor(i / COLS) + 0.5, id: game.nextId++ })
    }
  }
  for (let d = game.ducks.length - 1; d >= 0; d--) {
    const duck = game.ducks[d]
    const cx = Math.floor(duck.x)
    const cy = Math.floor(duck.y)
    if (!inBounds(cx, cy) || game.water[idx(cx, cy)] < 0.05) {
      game.ducks.splice(d, 1)
      continue
    }
    if (!duck.tx && duck.tx !== 0) {
      duck.tx = duck.x
      duck.ty = duck.y
    }
    if (Math.hypot(duck.tx - duck.x, duck.ty - duck.y) < 0.15 || game.rng() < dt * 0.4) {
      const options = []
      for (const [dx, dy] of DIRS4) {
        const nx = cx + dx
        const ny = cy + dy
        if (inBounds(nx, ny) && game.water[idx(nx, ny)] > 0.05) options.push({ x: nx + 0.5, y: ny + 0.5 })
      }
      if (options.length) {
        const pick = options[Math.floor(game.rng() * options.length)]
        duck.tx = pick.x
        duck.ty = pick.y
      }
    }
    const dx = duck.tx - duck.x
    const dy = duck.ty - duck.y
    const dist = Math.hypot(dx, dy) || 1
    const step = Math.min(dist, dt * 0.35)
    duck.x += (dx / dist) * step
    duck.y += (dy / dist) * step
  }
}

function millActive(game, o) {
  const x = Math.round(o.x)
  const y = Math.round(o.y)
  for (const [dx, dy] of DIRS8) {
    const nx = x + dx
    const ny = y + dy
    if (!inBounds(nx, ny)) continue
    const j = idx(nx, ny)
    if (game.water[j] < 0.035) continue
    if (Math.hypot(game.flowx[j], game.flowy[j]) > 0.28) return true
  }
  return false
}

export function stepVillage(game, dt) {
  for (const o of game.objects) {
    if (o.type === 'mill') o.active = millActive(game, o)
    o.age = (o.age || 0) + dt
  }

  for (const h of game.houses) {
    if (h.progress < 1) {
      h.progress = Math.min(1, h.progress + dt / 6.2)
      if (h.progress >= 1 && !h.celebrated) {
        h.celebrated = true
        plantGardens(game, h)
        game.pathDirty = true
        emit(game, 'house', { x: h.x + 1, y: h.y + 1 })
      }
    }
  }

  const cap = housingCap(game)
  if (game.houses.length < cap && game.stats.channel >= 6 && game.stats.grass >= 16) {
    game.settlerTimer -= dt
    if (game.settlerTimer <= 0) {
      const appeal = computeAppeal(game)
      let interval = game.houses.length === 0 ? 2.5 : 11
      interval *= 1 / (1 + appeal * 0.07)
      if (game.objects.some((o) => o.type === 'mill' && o.active)) interval *= 0.58
      if (seasonIndex(game) === 3) interval *= 1.45
      game.settlerTimer = Math.max(6, interval)
      const plot = findHousePlot(game)
      if (plot) spawnHouse(game, plot)
      else game.settlerTimer = 4
    }
  }

  for (const v of game.villagers) {
    v.timer -= dt
    if (v.timer <= 0 || !v.path) chooseActivity(game, v)
    moveVillager(game, v, dt)
  }

  if (game.pathDirty) rebuildPaths(game)
  else if (Math.floor(game.clock * 2) !== Math.floor((game.clock - dt) * 2)) {
    for (let i = 0; i < game.path.length; i++) {
      if (game.path[i] && game.water[i] > 0.05 && !cellHasBridge(game, i % COLS, Math.floor(i / COLS))) {
        game.pathDirty = true
        break
      }
    }
    if (game.pathDirty) rebuildPaths(game)
  }

  updateDucks(game, dt)
}

export function computeAppeal(game) {
  let appeal = game.stats.trees * 0.12 + game.houses.length * 0.35
  for (const o of game.objects) {
    if (o.type === 'flowers') appeal += 0.55
    else if (o.type === 'tree') appeal += 0.4
    else if (o.type === 'lantern') appeal += 0.3
    else if (o.type === 'bench') appeal += 0.25
    else if (o.type === 'chickens') appeal += 0.5
    else if (o.type === 'sheep') appeal += 0.55
    else if (o.type === 'hive') appeal += 0.45
    else if (o.type === 'boat') appeal += 0.35
    else if (o.type === 'well') appeal += 0.5
    else if (o.type === 'bridge') appeal += 0.7
    else if (o.type === 'mill' && o.active) appeal += 2.4
  }
  return appeal
}

export function refreshStats(game) {
  let channel = 0
  let trees = 0
  let grass = 0
  let pathCells = 0
  let ripe = 0
  for (let i = 0; i < game.elev.length; i++) {
    if (!game.springMask[i] && carveOf(game, i) > 0.08 && game.water[i] > 0.03) channel++
    if (game.plant[i] && game.plant[i] !== 3 && game.growth[i] > 0.72 && carveOf(game, i) < 0.1) trees++
    if (game.green[i] > 0.45 && game.shown[i] < 0.04) grass++
    if (game.path[i]) pathCells++
    if (game.garden[i] > 0.85) ripe++
  }
  for (const o of game.objects) if (o.type === 'tree') trees++

  let oasis = false
  for (const o of game.objects) {
    if (o.type !== 'well') continue
    const x = Math.round(o.x)
    const y = Math.round(o.y)
    for (let dy = -4; dy <= 4 && !oasis; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const nx = x + dx
        const ny = y + dy
        if (!inBounds(nx, ny)) continue
        const i = idx(nx, ny)
        if (game.green[i] < 0.62) continue
        let far = true
        for (let r = 0; r < game.water.length; r++) {
          if (game.water[r] <= 0.04 || game.springMask[r]) continue
          const wx = r % COLS
          const wy = Math.floor(r / COLS)
          if (Math.hypot(wx - nx, wy - ny) < 5) {
            far = false
            break
          }
        }
        if (far) oasis = true
      }
    }
  }

  const dark = phaseOf(timeOfDay(game)) === 'night'
  const lanternNight = dark && game.objects.some((o) => o.type === 'lantern')
  game.stats = {
    channel,
    trees,
    grass,
    pathCells,
    ripeGardens: ripe,
    oasis,
    lanternNight,
    bridgeCrossings: game.bridgeCrossings,
    people: game.villagers.length,
    houses: game.houses.filter((h) => h.progress >= 1).length
  }
}

export function checkGoals(game) {
  const fresh = []
  for (const [id, test] of Object.entries(GOAL_CHECKS)) {
    if (game.goals[id]) continue
    if (test(game)) {
      game.goals[id] = true
      fresh.push(id)
      emit(game, 'goal', { id })
    }
  }
  return fresh
}

export function stepClock(game, dt) {
  const before = seasonIndex(game)
  game.clock += dt
  const bit = 1 << seasonIndex(game)
  if ((game.seasonsSeen & bit) === 0) game.seasonsSeen |= bit
  return seasonIndex(game) !== before
}

export function step(game, dt) {
  stepClock(game, dt)
  stepWater(game, dt)
  stepNature(game, dt)
  refreshStats(game)
  stepVillage(game, dt)
  refreshStats(game)
  checkGoals(game)
  return game.events.splice(0, game.events.length)
}

function fail(reason) {
  return { ok: false, reason }
}

export function canPlace(game, type, x, y) {
  if (!inBounds(x, y)) return fail('Qui non c’è valle.')
  if (type === 'bridge') return canPlaceBridge(game, x, y)
  if (objectAt(game, x, y)) return fail('C’è già qualcosa.')
  for (const h of game.houses) {
    if (x >= h.x && x < h.x + 2 && y >= h.y && y < h.y + 2) return fail('Qui c’è una casa.')
  }
  const i = idx(x, y)
  const wet = game.water[i] > 0.05 || game.shown[i] > 0.06
  const green = game.green[i]
  if (type === 'boat') {
    if (game.water[i] < 0.07) return fail('La barca vuole l’acqua.')
    return { ok: true }
  }
  if (wet) return fail('Meglio sulla terra asciutta.')
  if (type === 'mill') {
    let shore = false
    for (const [dx, dy] of DIRS8) {
      if (!inBounds(x + dx, y + dy)) continue
      const j = idx(x + dx, y + dy)
      if (game.water[j] > 0.04 && Math.hypot(game.flowx[j], game.flowy[j]) > 0.22) shore = true
    }
    if (!shore) return fail('Il mulino va a riva, dove l’acqua corre.')
    return { ok: true }
  }
  if (type === 'sheep' && green < 0.35) return fail('Le pecore vogliono un prato.')
  if (type === 'chickens' && green < 0.2 && game.moisture[i] < 0.3) return fail('Le galline stanno meglio sull’erba.')
  if (type === 'hive' && green < 0.25) return fail('L’arnia vuole un po’ di verde intorno.')
  if (type === 'bench') {
    const near = game.path[i] || game.moisture[i] > 0.35 || game.houses.some((h) => Math.hypot(h.x + 1 - x, h.y + 1 - y) < 4.2)
    if (!near) return fail('Meglio vicino all’acqua, a un sentiero o a una casa.')
  }
  if ((type === 'tree' || type === 'well') && game.elev[i] > 0.9) return fail('Qui è troppo ripido.')
  return { ok: true }
}

function canPlaceBridge(game, x, y) {
  const i = idx(x, y)
  if (game.water[i] < 0.05 && game.shown[i] < 0.06) return fail('Il ponte si posa sull’acqua.')
  if (objectAt(game, x, y, 'bridge')) return fail('C’è già un ponte.')
  const span = bridgeSpan(game, x, y)
  if (!span) return fail('Serve un punto fra due rive.')
  return { ok: true, spans: span }
}

function landCell(game, x, y) {
  if (!inBounds(x, y)) return false
  const i = idx(x, y)
  return game.water[i] < 0.045 && carveOf(game, i) < 0.12
}

function bridgeSpan(game, x, y) {
  const axes = [[[-1, 0], [1, 0]], [[0, -1], [0, 1]]]
  let best = null
  for (const [a, b] of axes) {
    const cells = [{ x, y }]
    let hitA = false
    let hitB = false
    for (const dir of [a, b]) {
      for (let step = 1; step <= 3; step++) {
        const nx = x + dir[0] * step
        const ny = y + dir[1] * step
        if (!inBounds(nx, ny)) break
        if (landCell(game, nx, ny)) {
          if (dir === a) hitA = true
          else hitB = true
          break
        }
        if (game.water[idx(nx, ny)] > 0.04) cells.push({ x: nx, y: ny })
        else break
      }
    }
    if (hitA && hitB && (!best || cells.length < best.length)) best = cells
  }
  return best
}

export function placeObject(game, type, x, y) {
  const check = canPlace(game, type, x, y)
  if (!check.ok) return check
  const obj = {
    id: game.nextId++,
    type,
    x,
    y,
    age: 0,
    active: false,
    spans: check.spans || [{ x, y }]
  }
  game.objects.push(obj)
  pushUndo(game, { type: 'place', obj })
  game.pathDirty = true
  emit(game, 'place', { type, x, y })
  return { ok: true, obj }
}

export function eraseAt(game, x, y) {
  let best = null
  let bestD = 0.95
  for (const o of game.objects) {
    const pts = o.type === 'bridge' ? o.spans : [{ x: o.x, y: o.y }]
    for (const p of pts) {
      const d = Math.hypot(p.x + 0.5 - x, p.y + 0.5 - y)
      if (d < bestD) {
        bestD = d
        best = o
      }
    }
  }
  if (!best) return { ok: false, reason: 'Tocca un oggetto da togliere. Per chiudere un canale usa Riempi.' }
  game.objects = game.objects.filter((o) => o.id !== best.id)
  pushUndo(game, { type: 'remove', obj: best })
  game.pathDirty = true
  return { ok: true, obj: best }
}

export function describeVillager(v) {
  switch (v.state) {
    case 'build': return 'sta alzando i muri di casa'
    case 'garden': return 'innaffia l’orto e sistema le piante'
    case 'fish': return 'pesca dalla riva, in silenzio'
    case 'boat': return 'rema piano e guarda i pesci'
    case 'sleep': return 'dorme al caldo'
    case 'chat': return v.withName ? `chiacchiera con ${v.withName}` : 'chiacchiera con un vicino'
    case 'sit': return 'si riposa sulla panchina'
    case 'feed': return 'dà da mangiare alle galline'
    case 'sheep': return 'tiene d’occhio le pecore'
    case 'watch': return 'guarda passare l’acqua'
    case 'mill': return 'porta un sacco di grano al mulino'
    case 'lantern': return 'accende le lanterne della sera'
    case 'flower': return 'raccoglie un mazzetto di fiori'
    case 'walk': return 'cammina per il sentiero'
    default: return 'si guarda intorno'
  }
}

export function villagerMood(v) {
  if (v.state === 'sleep') return 'Nel sonno'
  if (v.state === 'chat' || v.state === 'flower') return 'Di buon umore'
  if (v.state === 'boat' || v.state === 'fish' || v.state === 'watch' || v.state === 'sit') return 'In pace'
  if (v.state === 'build' || v.state === 'mill' || v.state === 'garden') return 'Al lavoro'
  return 'In cammino'
}

export function pickAt(game, x, y) {
  let bestV = null
  let bestD = 0.85
  for (const v of game.villagers) {
    if (v.state === 'sleep') continue
    const d = Math.hypot(v.x - x, v.y - y)
    if (d < bestD) {
      bestD = d
      bestV = v
    }
  }
  if (bestV) return { kind: 'villager', id: bestV.id }
  for (const h of game.houses) {
    if (x >= h.x - 0.2 && x < h.x + 2.2 && y >= h.y - 0.3 && y < h.y + 2.3) return { kind: 'house', id: h.id }
  }
  return null
}

export { COLS, ROWS, DAY_LEN }
