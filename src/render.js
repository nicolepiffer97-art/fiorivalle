import { COLS, ROWS } from './data.js'
import { phaseOf, seasonIndex, timeOfDay } from './sim.js'
import { hash2 } from './rng.js'

const SAND_A = [214, 184, 128]
const SAND_B = [186, 146, 92]
const SOIL = [122, 84, 52]
const ROCK = [132, 124, 112]
const GRASS = [108, 158, 68]
const GRASS_DEEP = [62, 112, 52]
const GRASS_AUTUMN = [168, 140, 64]
const GRASS_WINTER = [154, 158, 132]
const PATH = [198, 168, 116]

function mix(a, b, t) {
  const k = Math.max(0, Math.min(1, t))
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}
function shade(c, k) {
  return [c[0] * k, c[1] * k, c[2] * k]
}
function css(c, a = 1) {
  const r = c[0] | 0
  const g = c[1] | 0
  const b = c[2] | 0
  return a < 1 ? `rgba(${r},${g},${b},${a})` : `rgb(${r},${g},${b})`
}
function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v))
}
function smooth(t) {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

export function createView(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const view = {
    cell: 16,
    originX: 0,
    originY: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
    cssW: 300,
    cssH: 400,
    dpr: 1,
    reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  const particles = []
  let last = performance.now()

  function resize(cssW, cssH) {
    view.cssW = cssW
    view.cssH = cssH
    view.dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.max(1, Math.round(cssW * view.dpr))
    canvas.height = Math.max(1, Math.round(cssH * view.dpr))
    layout()
  }

  function layout() {
    const pad = 6
    const fit = Math.min((view.cssW - pad * 2) / COLS, (view.cssH - pad * 2) / ROWS)
    view.cell = Math.max(8, fit) * view.zoom
    const mapW = COLS * view.cell
    const mapH = ROWS * view.cell
    if (mapW <= view.cssW) view.panX = 0
    else view.panX = clamp(view.panX, -(mapW - view.cssW) / 2, (mapW - view.cssW) / 2)
    if (mapH <= view.cssH) view.panY = 0
    else view.panY = clamp(view.panY, -(mapH - view.cssH) / 2, (mapH - view.cssH) / 2)
    view.originX = (view.cssW - mapW) / 2 + view.panX
    view.originY = (view.cssH - mapH) / 2 + view.panY
  }

  function screenToWorld(sx, sy) {
    return { x: (sx - view.originX) / view.cell, y: (sy - view.originY) / view.cell }
  }
  function worldToScreen(x, y) {
    return { x: view.originX + x * view.cell, y: view.originY + y * view.cell }
  }
  function zoomBy(factor, sx, sy) {
    const before = screenToWorld(sx, sy)
    view.zoom = clamp(view.zoom * factor, 1, 3.1)
    layout()
    const after = worldToScreen(before.x, before.y)
    view.panX += sx - after.x
    view.panY += sy - after.y
    layout()
  }
  function panBy(dx, dy) {
    view.panX += dx
    view.panY += dy
    layout()
  }
  function resetZoom() {
    view.zoom = 1
    view.panX = 0
    view.panY = 0
    layout()
  }

  function burst(kind, x, y) {
    const n = kind === 'house' ? 14 : kind === 'dig' ? 6 : 8
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * Math.PI * 2
      const sp = kind === 'dig' ? 0.4 + Math.random() * 0.8 : 0.3 + Math.random() * 1.1
      particles.push({
        kind,
        x: x + (Math.random() - 0.5) * 0.4,
        y: y + (Math.random() - 0.5) * 0.3,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - (kind === 'dig' ? 0.2 : 0.8),
        life: 0,
        max: kind === 'house' ? 1.1 : 0.7,
        color: kind === 'dig' ? [150, 110, 70] : [255, 214, 120],
        size: kind === 'house' ? 2.2 : 1.6
      })
    }
  }

  function spawnAmbient(game, dt) {
    if (view.reduce || particles.length > 70) return
    const season = seasonIndex(game)
    const t = timeOfDay(game)
    const phase = phaseOf(t)
    const chance = dt * 4
    if (season === 3 && Math.random() < chance) {
      particles.push({ kind: 'snow', x: Math.random() * COLS, y: -0.4, vx: 0.15, vy: 1.1, life: 0, max: 7, color: [250, 252, 255], size: 1.4 })
    } else if (season === 2 && Math.random() < chance * 0.7) {
      particles.push({ kind: 'leaf', x: Math.random() * COLS, y: -0.3, vx: 0.25, vy: 0.55, life: 0, max: 8, color: [196, 112, 48], size: 2 })
    } else if (season === 0 && phase !== 'night' && game.stats.grass > 24 && Math.random() < chance * 0.45) {
      particles.push({ kind: 'petal', x: Math.random() * COLS, y: -0.3, vx: 0.2, vy: 0.35, life: 0, max: 9, color: [244, 176, 196], size: 1.8 })
    }
    if (season === 1 && phase === 'night' && Math.random() < dt * 1.2 && particles.filter((p) => p.kind === 'fly').length < 10) {
      particles.push({
        kind: 'fly',
        x: 2 + Math.random() * (COLS - 4),
        y: 2 + Math.random() * (ROWS - 4),
        vx: 0,
        vy: 0,
        life: 0,
        max: 4 + Math.random() * 3,
        color: [220, 255, 140],
        size: 1.5
      })
    }
  }

  function draw(game, ui, now) {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    layout()
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0)
    const season = seasonIndex(game)
    const tod = timeOfDay(game)
    const phase = phaseOf(tod)
    ctx.fillStyle = paper(phase, season)
    ctx.fillRect(0, 0, view.cssW, view.cssH)
    drawTerrain(game, season, tod)
    drawWater(game, season, now)
    drawReeds(game)
    drawEntities(game, season, phase, now)
    drawGrade(game, tod, season)
    drawLights(game, tod)
    spawnAmbient(game, dt)
    drawParticles(dt, now)
    drawOverlay(game, ui, now)
    vignette()
  }

  function paper(phase, season) {
    if (phase === 'night') return '#1c2836'
    if (phase === 'dusk') return '#e4b08a'
    if (phase === 'dawn') return '#f0c4a6'
    if (season === 3) return '#e3e0d2'
    return '#e8d3ae'
  }

  function groundCanvas() {
    if (view.ground) return view.ground
    view.ground = document.createElement('canvas')
    view.ground.width = COLS
    view.ground.height = ROWS
    view.gctx = view.ground.getContext('2d', { willReadFrequently: true })
    view.waterLayer = document.createElement('canvas')
    view.waterLayer.width = COLS * 4
    view.waterLayer.height = ROWS * 4
    view.wctx = view.waterLayer.getContext('2d')
    return view.ground
  }

  function drawTerrain(game, season, tod) {
    groundCanvas()
    const sun = Math.cos((tod - 0.18) * Math.PI * 2)
    const img = view.gctx.createImageData(COLS, ROWS)
    const data = img.data
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x
        const elev = game.elev[i]
        const left = game.elev[y * COLS + Math.max(0, x - 1)]
        const right = game.elev[y * COLS + Math.min(COLS - 1, x + 1)]
        const up = game.elev[Math.max(0, y - 1) * COLS + x]
        const down = game.elev[Math.min(ROWS - 1, y + 1) * COLS + x]
        const light = clamp(0.9 + (-(right - left) * sun - (down - up) * 0.7) * 4.6, 0.68, 1.16)
        const carve = game.original[i] - elev
        let grass = GRASS
        if (season === 2) grass = GRASS_AUTUMN
        if (season === 3) grass = GRASS_WINTER
        if (game.moisture[i] > 0.55 && season !== 3) grass = mix(GRASS, GRASS_DEEP, 0.55)
        const dry = mix([222, 196, 142], [150, 116, 74], smooth((elev - 0.46) / 0.4))
        let col = mix(dry, grass, smooth(game.green[i]))
        if (elev > 0.78) col = mix(col, ROCK, smooth((elev - 0.78) / 0.16))
        if (carve > 0.05 && game.shown[i] < 0.035) col = mix(col, SOIL, Math.min(1, carve * 4.2))
        if (game.path[i]) col = mix(col, PATH, 0.8)
        if (game.garden[i] > 0) col = mix(col, [128, 86, 48], 0.62)
        col = shade(col, light)
        const p = i * 4
        data[p] = col[0]
        data[p + 1] = col[1]
        data[p + 2] = col[2]
        data[p + 3] = 255
      }
    }
    view.gctx.putImageData(img, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    const mapW = COLS * view.cell
    const mapH = ROWS * view.cell
    ctx.drawImage(view.ground, view.originX, view.originY, mapW, mapH)
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x
        const [rx, ry, rw, rh] = rect(x, y)
        if (game.garden[i] > 0.15 && game.shown[i] < 0.04) drawCrops(rx, ry, rw, game.garden[i], season, x, y)
        else if (game.green[i] > 0.5 && game.shown[i] < 0.04 && !game.path[i] && hash2(x, y, 5) > 0.62) {
          blade(rx, ry, rw, rh, game.green[i], season, x, y)
        }
        if (game.green[i] > 0.66 && game.moisture[i] > 0.4 && season !== 3 && hash2(x, y, 9) > (season === 0 ? 0.62 : 0.84)) {
          blossom(rx + rw * (0.3 + hash2(x, y, 8) * 0.4), ry + rh * 0.62, rw, hash2(x, y, 13), 0.95)
        }
        if (game.solid[i] && x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1 && hash2(x, y, 4) > 0.25) {
          drawPebble(rx + rw * 0.5, ry + rh * 0.55, rw)
        }
      }
    }
  }

  function drawPebble(x, y, size) {
    ctx.fillStyle = 'rgba(120, 110, 98, 0.85)'
    ctx.beginPath()
    ctx.ellipse(x, y, size * 0.16, size * 0.1, 0.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(168, 158, 146, 0.9)'
    ctx.beginPath()
    ctx.ellipse(x - size * 0.16, y + size * 0.08, size * 0.1, size * 0.07, -0.3, 0, Math.PI * 2)
    ctx.fill()
  }

  function rect(x, y) {
    const x0 = Math.round(view.originX + x * view.cell)
    const y0 = Math.round(view.originY + y * view.cell)
    const x1 = Math.round(view.originX + (x + 1) * view.cell)
    const y1 = Math.round(view.originY + (y + 1) * view.cell)
    return [x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)]
  }

  function blade(rx, ry, rw, rh, green, season, x, y) {
    const col = season === 2 ? '#8a6a28' : season === 3 ? '#6d7358' : green > 0.75 ? '#3f6d32' : '#5d8a3e'
    ctx.strokeStyle = col
    ctx.lineWidth = 1
    ctx.lineCap = 'round'
    const n = 2 + ((x * 3 + y) % 2)
    for (let k = 0; k < n; k++) {
      const px = rx + rw * (0.28 + ((hash2(x + k, y, 2) * 0.5) % 0.5))
      const py = ry + rh * 0.78
      const h = rh * (0.28 + hash2(x, y + k, 4) * 0.28) * Math.min(1, green + 0.2)
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.quadraticCurveTo(px + rw * 0.08, py - h * 0.6, px - rw * 0.02, py - h)
      ctx.stroke()
    }
  }

  function blossom(x, y, size, salt, alpha) {
    const colors = ['#f2d35c', '#f4a3c2', '#f7f4ea', '#e39ad4', '#f0a05a']
    ctx.globalAlpha = alpha
    ctx.fillStyle = colors[Math.floor(salt * colors.length) % colors.length]
    ctx.beginPath()
    ctx.arc(x, y, Math.max(1.2, size * 0.09), 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  function drawCrops(rx, ry, rw, grow, season, x, y) {
    ctx.save()
    if (season === 3) {
      ctx.fillStyle = 'rgba(90,70,40,0.25)'
      ctx.fillRect(rx + 2, ry + rw * 0.25, rw - 4, rw * 0.5)
      ctx.restore()
      return
    }
    const rows = 3
    for (let k = 0; k < rows; k++) {
      const y0 = ry + rw * (0.28 + k * 0.18)
      ctx.strokeStyle = grow > 0.55 ? '#3f7a34' : '#6a8f48'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(rx + 3, y0)
      ctx.lineTo(rx + rw - 3, y0)
      ctx.stroke()
      if (grow > 0.45 && season !== 0) {
        ctx.fillStyle = season === 2 ? '#e07a28' : '#d6453d'
        const dots = season === 2 ? 2 : 3
        for (let d = 0; d < dots; d++) {
          const px = rx + 5 + ((hash2(x + d, y + k, 8) * rw) % (rw - 10))
          ctx.beginPath()
          ctx.arc(px, y0 - 1, season === 2 ? 1.7 : 1.2, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
    ctx.restore()
  }

  function drawWater(game, season, now) {
    groundCanvas()
    const wctx = view.wctx
    const scale = 4
    wctx.clearRect(0, 0, COLS * scale, ROWS * scale)
    const t = now / 1000
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x
        const depth = game.shown[i]
        if (depth < 0.012) continue
        const shallow = season === 3 ? [186, 214, 220] : [168, 214, 204]
        const deep = [32, 112, 132]
        const body = mix(shallow, deep, Math.min(1, depth / 0.16))
        const px = (x + 0.5) * scale
        const py = (y + 0.5) * scale
        const radius = 2.15 + Math.min(2.4, depth * 8)
        wctx.fillStyle = css(mix(shallow, [214, 196, 150], 0.25), 0.35)
        wctx.beginPath()
        wctx.arc(px, py, radius + 1.3, 0, Math.PI * 2)
        wctx.fill()
        wctx.fillStyle = css(body, 0.88)
        wctx.beginPath()
        wctx.arc(px, py, radius, 0, Math.PI * 2)
        wctx.fill()
      }
    }
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(view.waterLayer, view.originX, view.originY, COLS * view.cell, ROWS * view.cell)
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x
        const depth = game.shown[i]
        if (depth < 0.03 || hash2(x, y, 3) < 0.55) continue
        const c = worldToScreen(x + 0.5, y + 0.5)
        const fx = game.flowx[i]
        const fy = game.flowy[i]
        const flow = Math.hypot(fx, fy)
        const drift = (t * (0.45 + flow) + hash2(x, y, 6)) % 1
        ctx.fillStyle = 'rgba(255,255,255,0.55)'
        ctx.beginPath()
        ctx.arc(c.x + fx * view.cell * (drift - 0.5) * 0.7, c.y + fy * view.cell * (drift - 0.5) * 0.7, Math.max(0.8, view.cell * 0.045), 0, Math.PI * 2)
        ctx.fill()
        if (depth > 0.11 && hash2(x, y, 17) > 0.8) {
          const fp = (t * 0.22 + hash2(x, y, 19)) % 1
          ctx.fillStyle = 'rgba(24, 64, 78, 0.35)'
          ctx.beginPath()
          ctx.ellipse(c.x + (fp - 0.5) * view.cell * 0.4, c.y, view.cell * 0.09, view.cell * 0.035, fx * 0.5, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
    const s = worldToScreen(game.spring.x + 0.5, game.spring.y + 0.5)
    const glow = ctx.createRadialGradient(s.x, s.y, view.cell * 0.2, s.x, s.y, view.cell * 2.4)
    glow.addColorStop(0, 'rgba(220,255,250,0.28)')
    glow.addColorStop(1, 'rgba(220,255,250,0)')
    ctx.fillStyle = glow
    ctx.beginPath()
    ctx.arc(s.x, s.y, view.cell * 2.4, 0, Math.PI * 2)
    ctx.fill()
  }

  function drawReeds(game) {
    ctx.strokeStyle = '#3e6a40'
    ctx.lineWidth = 1
    ctx.lineCap = 'round'
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (hash2(x, y, 23) < 0.78) continue
        const i = y * COLS + x
        if (game.shown[i] > 0.03 || game.green[i] < 0.25) continue
        let shore = false
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue
          if (game.shown[ny * COLS + nx] > 0.04) shore = true
        }
        if (!shore) continue
        const c = worldToScreen(x + 0.35, y + 0.7)
        ctx.beginPath()
        ctx.moveTo(c.x, c.y)
        ctx.lineTo(c.x + view.cell * 0.05, c.y - view.cell * 0.45)
        ctx.moveTo(c.x + view.cell * 0.16, c.y)
        ctx.lineTo(c.x + view.cell * 0.22, c.y - view.cell * 0.32)
        ctx.stroke()
      }
    }
  }

  function drawEntities(game, season, phase, now) {
    const ents = []
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x
        const kind = game.plant[i]
        if (!kind || game.growth[i] < 0.05) continue
        if (game.original[i] - game.elev[i] > 0.1) continue
        ents.push({ y: y + 0.8, draw: (c) => drawPlant(c, x + 0.5, y + 0.72, game.growth[i], kind, season, now, hash2(x, y, 4)) })
      }
    }
    for (const obj of game.objects) ents.push({ y: obj.y + 0.8, draw: (c) => drawObject(c, game, obj, season, phase, now) })
    for (const house of game.houses) ents.push({ y: house.y + 2, draw: (c) => drawHouse(c, house, phase, now) })
    for (const duck of game.ducks) ents.push({ y: duck.y, draw: (c) => drawDuck(c, duck, now) })
    for (const v of game.villagers) {
      if (asleepInside(game, v)) continue
      ents.push({ y: v.y, draw: (c) => drawPerson(c, game, v, season, now) })
    }
    ents.sort((a, b) => a.y - b.y)
    for (const ent of ents) ent.draw(ctx)
  }

  function drawPlant(c, x, y, growth, kind, season, now, salt) {
    const p = worldToScreen(x, y)
    const sway = view.reduce ? 0 : Math.sin(now / 700 + salt * 12) * view.cell * 0.05 * growth
    const h = view.cell * (0.35 + growth * (kind === 3 ? 0.7 : 1.35))
    c.fillStyle = 'rgba(60,45,25,0.16)'
    c.beginPath()
    c.ellipse(p.x, p.y + view.cell * 0.08, view.cell * 0.28 * growth, view.cell * 0.1 * growth, 0, 0, Math.PI * 2)
    c.fill()
    if (growth < 0.22) {
      c.strokeStyle = '#4d7a38'
      c.lineWidth = 1.4
      c.beginPath()
      c.moveTo(p.x, p.y)
      c.lineTo(p.x + sway, p.y - h)
      c.stroke()
      c.fillStyle = '#b6d86a'
      c.beginPath()
      c.arc(p.x + sway, p.y - h, view.cell * 0.1, 0, Math.PI * 2)
      c.fill()
      return
    }
    if (kind === 2) {
      const layers = [[0.55, '#2f5d3a'], [0.38, '#3f7348'], [0.22, '#6ea15a']]
      c.fillStyle = '#6a4a2e'
      c.fillRect(p.x - view.cell * 0.04, p.y - h * 0.35, view.cell * 0.08, h * 0.4)
      layers.forEach((layer, index) => {
        c.fillStyle = layer[1]
        c.beginPath()
        c.moveTo(p.x + sway, p.y - h * (0.45 + index * 0.18))
        c.lineTo(p.x - view.cell * layer[0] + sway, p.y - h * (0.15 + index * 0.12))
        c.lineTo(p.x + view.cell * layer[0] + sway, p.y - h * (0.15 + index * 0.12))
        c.closePath()
        c.fill()
      })
      return
    }
    if (kind === 3) {
      c.fillStyle = season === 2 ? '#c47a32' : season === 3 ? '#5c6848' : '#4f8a3e'
      c.beginPath()
      c.arc(p.x + sway, p.y - h * 0.45, view.cell * 0.28 * growth, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = season === 2 ? '#e0a050' : '#7db85a'
      c.beginPath()
      c.arc(p.x - view.cell * 0.12 + sway, p.y - h * 0.62, view.cell * 0.16 * growth, 0, Math.PI * 2)
      c.fill()
      return
    }
    c.fillStyle = '#6d452c'
    c.fillRect(p.x - view.cell * 0.045, p.y - h * 0.42, view.cell * 0.09, h * 0.46)
    if (season === 3) {
      c.strokeStyle = '#6a4e38'
      c.lineWidth = 1.3
      c.beginPath()
      c.moveTo(p.x, p.y - h * 0.2)
      c.lineTo(p.x + sway, p.y - h)
      c.moveTo(p.x + sway, p.y - h * 0.75)
      c.lineTo(p.x - view.cell * 0.28 + sway, p.y - h * 0.95)
      c.moveTo(p.x + sway, p.y - h * 0.68)
      c.lineTo(p.x + view.cell * 0.3 + sway, p.y - h * 0.9)
      c.stroke()
      return
    }
    const canopy = season === 2 ? [196, 112, 48] : season === 0 && growth > 0.75 ? [214, 154, 176] : salt > 0.5 ? [86, 150, 64] : [64, 122, 58]
    const r = view.cell * (0.22 + growth * 0.38)
    const cy = p.y - h * 0.62
    c.fillStyle = css(shade(canopy, 0.82))
    c.beginPath()
    c.arc(p.x + sway, cy + r * 0.25, r * 0.92, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = css(canopy)
    c.beginPath()
    c.arc(p.x - r * 0.32 + sway, cy, r * 0.72, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = css(shade(canopy, 1.18))
    c.beginPath()
    c.arc(p.x + r * 0.1 + sway, cy - r * 0.28, r * 0.55, 0, Math.PI * 2)
    c.fill()
    if (season === 0 && growth > 0.7) {
      for (let k = 0; k < 4; k++) blossom(p.x + Math.cos(k * 2 + salt * 6) * r * 0.6 + sway, cy + Math.sin(k) * r * 0.35, view.cell, salt + k * 0.2, 0.9)
    }
  }

  function drawObject(c, game, obj, season, phase, now) {
    const pop = clamp((obj.age || 10) / 0.35, 0, 1)
    const scale = 0.7 + 0.3 * (1 - Math.pow(1 - pop, 3))
    if (obj.type === 'bridge') return drawBridge(c, obj, scale)
    const p = worldToScreen(obj.x + 0.5, obj.y + 0.72)
    c.save()
    c.translate(p.x, p.y)
    c.scale(scale, scale)
    c.translate(-p.x, -p.y)
    if (obj.type === 'tree') drawPlant(c, obj.x + 0.5, obj.y + 0.72, 1, 1, season, now, obj.id * 0.17)
    else if (obj.type === 'flowers') drawFlowerPatch(c, p)
    else if (obj.type === 'mill') drawMill(c, game, obj, p, now)
    else if (obj.type === 'well') drawWell(c, p)
    else if (obj.type === 'boat') drawBoat(c, p, now)
    else if (obj.type === 'chickens') drawChickens(c, p, now)
    else if (obj.type === 'sheep') drawSheep(c, p, now)
    else if (obj.type === 'lantern') drawLantern(c, p, phase, now)
    else if (obj.type === 'bench') drawBench(c, p)
    else if (obj.type === 'hive') drawHive(c, p, now)
    c.restore()
  }

  function drawFlowerPatch(c, p) {
    const colors = ['#f2d35c', '#f4a3c2', '#f7f4ea', '#e39ad4', '#f0a05a']
    for (let i = 0; i < 5; i++) {
      const ang = i * 1.3
      const x = p.x + Math.cos(ang) * view.cell * 0.22
      const y = p.y + Math.sin(ang) * view.cell * 0.12
      c.strokeStyle = '#3e6b34'
      c.lineWidth = 1
      c.beginPath()
      c.moveTo(x, y + 4)
      c.lineTo(x, y)
      c.stroke()
      c.fillStyle = colors[i]
      c.beginPath()
      c.arc(x, y - 1, view.cell * 0.1, 0, Math.PI * 2)
      c.fill()
    }
  }

  function drawBridge(c, obj, scale) {
    const spans = obj.spans
    const horiz = spans.every((s) => s.y === spans[0].y)
    for (const s of spans) {
      const p = worldToScreen(s.x + 0.5, s.y + 0.5)
      c.save()
      c.translate(p.x, p.y)
      c.scale(scale, scale)
      c.fillStyle = 'rgba(60,40,20,0.15)'
      c.fillRect(-view.cell * 0.42, view.cell * 0.12, view.cell * 0.84, view.cell * 0.12)
      c.fillStyle = '#9a6840'
      if (horiz) c.fillRect(-view.cell * 0.48, -view.cell * 0.16, view.cell * 0.96, view.cell * 0.32)
      else c.fillRect(-view.cell * 0.16, -view.cell * 0.48, view.cell * 0.32, view.cell * 0.96)
      c.strokeStyle = '#6e4528'
      c.lineWidth = 1
      c.strokeRect(horiz ? -view.cell * 0.48 : -view.cell * 0.16, horiz ? -view.cell * 0.16 : -view.cell * 0.48, horiz ? view.cell * 0.96 : view.cell * 0.32, horiz ? view.cell * 0.32 : view.cell * 0.96)
      c.fillStyle = '#c4925c'
      if (horiz) {
        for (let k = -1; k <= 1; k++) c.fillRect(-view.cell * 0.5, k * view.cell * 0.1 - 1, view.cell, 2)
      }
      c.restore()
    }
  }

  function drawMill(c, game, obj, p, now) {
    c.fillStyle = 'rgba(60,40,20,0.15)'
    c.beginPath()
    c.ellipse(p.x, p.y + view.cell * 0.2, view.cell * 0.4, view.cell * 0.12, 0, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#d9c7a4'
    roundRect(c, p.x - view.cell * 0.28, p.y - view.cell * 0.55, view.cell * 0.5, view.cell * 0.62, 2)
    c.fill()
    c.fillStyle = '#8e3b34'
    c.beginPath()
    c.moveTo(p.x - view.cell * 0.4, p.y - view.cell * 0.42)
    c.lineTo(p.x, p.y - view.cell * 1.05)
    c.lineTo(p.x + view.cell * 0.4, p.y - view.cell * 0.42)
    c.closePath()
    c.fill()
    let wx = p.x + view.cell * 0.42
    let wy = p.y - view.cell * 0.05
    const x = Math.round(obj.x)
    const y = Math.round(obj.y)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue
      if (game.water[ny * COLS + nx] > 0.04) {
        wx = p.x + dx * view.cell * 0.46
        wy = p.y + dy * view.cell * 0.2
      }
    }
    const spin = obj.active ? now / 280 : now / 2200
    c.save()
    c.translate(wx, wy)
    c.rotate(view.reduce ? 0 : spin)
    c.strokeStyle = '#6a4630'
    c.lineWidth = 2
    c.beginPath()
    c.arc(0, 0, view.cell * 0.2, 0, Math.PI * 2)
    c.stroke()
    c.beginPath()
    c.moveTo(-view.cell * 0.2, 0)
    c.lineTo(view.cell * 0.2, 0)
    c.moveTo(0, -view.cell * 0.2)
    c.lineTo(0, view.cell * 0.2)
    c.stroke()
    c.restore()
  }

  function drawWell(c, p) {
    c.fillStyle = '#8d8478'
    c.beginPath()
    c.ellipse(p.x, p.y, view.cell * 0.28, view.cell * 0.16, 0, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#243842'
    c.beginPath()
    c.ellipse(p.x, p.y, view.cell * 0.16, view.cell * 0.09, 0, 0, Math.PI * 2)
    c.fill()
    c.strokeStyle = '#6e5438'
    c.lineWidth = 2
    c.beginPath()
    c.moveTo(p.x - view.cell * 0.22, p.y)
    c.lineTo(p.x - view.cell * 0.16, p.y - view.cell * 0.48)
    c.lineTo(p.x + view.cell * 0.16, p.y - view.cell * 0.48)
    c.lineTo(p.x + view.cell * 0.22, p.y)
    c.stroke()
    c.fillStyle = '#a63d32'
    c.beginPath()
    c.moveTo(p.x - view.cell * 0.26, p.y - view.cell * 0.42)
    c.lineTo(p.x, p.y - view.cell * 0.68)
    c.lineTo(p.x + view.cell * 0.26, p.y - view.cell * 0.42)
    c.fill()
  }

  function drawBoat(c, p, now) {
    const bob = view.reduce ? 0 : Math.sin(now / 500) * view.cell * 0.04
    c.fillStyle = 'rgba(40,70,80,0.2)'
    c.beginPath()
    c.ellipse(p.x, p.y + view.cell * 0.16 + bob, view.cell * 0.32, view.cell * 0.08, 0, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#8d5434'
    c.beginPath()
    c.ellipse(p.x, p.y + bob, view.cell * 0.34, view.cell * 0.13, 0, 0, Math.PI)
    c.fill()
    c.fillStyle = '#c99562'
    c.beginPath()
    c.ellipse(p.x, p.y - view.cell * 0.02 + bob, view.cell * 0.22, view.cell * 0.07, 0, 0, Math.PI)
    c.fill()
  }

  function drawChickens(c, p, now) {
    for (let i = 0; i < 3; i++) {
      const x = p.x + Math.sin(now / 700 + i * 2) * view.cell * 0.28
      const y = p.y + Math.cos(now / 900 + i) * view.cell * 0.12
      const peck = view.reduce ? 0 : Math.max(0, Math.sin(now / 180 + i)) * 2
      c.fillStyle = i === 2 ? '#f2f2f2' : '#f4e2b0'
      c.beginPath()
      c.ellipse(x, y, view.cell * 0.12, view.cell * 0.08, 0, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = '#e07a32'
      c.beginPath()
      c.arc(x + view.cell * 0.1, y - view.cell * 0.04 + peck, view.cell * 0.045, 0, Math.PI * 2)
      c.fill()
    }
  }

  function drawSheep(c, p, now) {
    for (let i = 0; i < 2; i++) {
      const x = p.x + (i === 0 ? -1 : 1) * view.cell * 0.18 + Math.sin(now / 1100 + i) * 2
      const y = p.y + Math.cos(now / 1000 + i) * 1.5
      c.fillStyle = '#f7f4ee'
      c.beginPath()
      c.arc(x, y, view.cell * 0.16, 0, Math.PI * 2)
      c.arc(x + view.cell * 0.1, y + 1, view.cell * 0.12, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = '#3a3128'
      c.beginPath()
      c.arc(x + view.cell * 0.16, y - 1, view.cell * 0.05, 0, Math.PI * 2)
      c.fill()
    }
  }

  function drawLantern(c, p, phase, now) {
    c.strokeStyle = '#5c4634'
    c.lineWidth = 2
    c.beginPath()
    c.moveTo(p.x, p.y + view.cell * 0.15)
    c.lineTo(p.x, p.y - view.cell * 0.42)
    c.stroke()
    const flicker = phase === 'day' ? 0.45 : 0.75 + Math.sin(now / 120) * 0.2
    c.fillStyle = `rgba(255, 196, 90, ${flicker})`
    roundRect(c, p.x - view.cell * 0.08, p.y - view.cell * 0.58, view.cell * 0.16, view.cell * 0.2, 2)
    c.fill()
  }

  function drawBench(c, p) {
    c.fillStyle = '#8a5a34'
    c.fillRect(p.x - view.cell * 0.28, p.y - view.cell * 0.08, view.cell * 0.56, view.cell * 0.08)
    c.fillRect(p.x - view.cell * 0.24, p.y - view.cell * 0.22, view.cell * 0.08, view.cell * 0.16)
    c.fillRect(p.x + view.cell * 0.16, p.y - view.cell * 0.22, view.cell * 0.08, view.cell * 0.16)
  }

  function drawHive(c, p, now) {
    c.fillStyle = '#e2b44a'
    roundRect(c, p.x - view.cell * 0.14, p.y - view.cell * 0.42, view.cell * 0.28, view.cell * 0.36, 4)
    c.fill()
    c.fillStyle = '#6a4630'
    c.fillRect(p.x - view.cell * 0.05, p.y - view.cell * 0.18, view.cell * 0.1, view.cell * 0.08)
    if (!view.reduce) {
      const ang = now / 400
      c.fillStyle = '#3a3128'
      c.beginPath()
      c.arc(p.x + Math.cos(ang) * view.cell * 0.28, p.y - view.cell * 0.2 + Math.sin(ang * 1.3) * view.cell * 0.12, 1.3, 0, Math.PI * 2)
      c.fill()
    }
  }

  function drawHouse(c, house, phase, now) {
    const p = worldToScreen(house.x + 1, house.y + 1.35)
    const grow = 1 - Math.pow(1 - clamp(house.progress, 0, 1), 2)
    const w = view.cell * 1.7 * Math.max(0.2, grow)
    const h = view.cell * 1.25 * Math.max(0.2, grow)
    c.fillStyle = 'rgba(70,50,30,0.16)'
    c.beginPath()
    c.ellipse(p.x, p.y + view.cell * 0.22, w * 0.48, view.cell * 0.12, 0, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = house.wall
    roundRect(c, p.x - w * 0.42, p.y - h * 0.25, w * 0.84, h * 0.5, 2)
    c.fill()
    c.fillStyle = '#6e5438'
    c.fillRect(p.x - w * 0.08, p.y - h * 0.02, w * 0.16, h * 0.28)
    const night = phase === 'night' || phase === 'dusk'
    c.fillStyle = night && house.progress >= 1 ? '#ffd27a' : '#8fb4c4'
    if (house.variant !== 2) c.fillRect(p.x + w * 0.16, p.y - h * 0.08, w * 0.14, h * 0.16)
    if (house.variant !== 1) c.fillRect(p.x - w * 0.32, p.y - h * 0.08, w * 0.12, h * 0.14)
    c.fillStyle = house.roof
    c.beginPath()
    c.moveTo(p.x - w * 0.58, p.y - h * 0.18)
    c.lineTo(p.x, p.y - h * 0.95)
    c.lineTo(p.x + w * 0.58, p.y - h * 0.18)
    c.closePath()
    c.fill()
    if (house.variant === 0 && grow > 0.8) {
      c.fillStyle = '#d9c7a4'
      c.fillRect(p.x + w * 0.18, p.y - h * 0.72, w * 0.08, h * 0.28)
    }
    if (grow < 1) {
      c.strokeStyle = 'rgba(90,60,30,0.45)'
      c.lineWidth = 1
      c.strokeRect(p.x - w * 0.5, p.y - h * 0.7, w, h * 0.9)
    }
  }

  function drawDuck(c, duck, now) {
    const p = worldToScreen(duck.x, duck.y)
    const bob = view.reduce ? 0 : Math.sin(now / 300 + duck.id) * 1
    c.fillStyle = '#f4f1e8'
    c.beginPath()
    c.ellipse(p.x, p.y + bob, view.cell * 0.14, view.cell * 0.08, 0, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#3a3128'
    c.beginPath()
    c.arc(p.x + view.cell * 0.1, p.y - view.cell * 0.04 + bob, view.cell * 0.045, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#e09a2e'
    c.fillRect(p.x + view.cell * 0.13, p.y - 1 + bob, view.cell * 0.06, 2)
  }

  function drawPerson(c, game, v, season, now) {
    let x = v.x
    let y = v.y
    if (v.state === 'boat') {
      const boat = game.objects.find((o) => o.type === 'boat' && Math.hypot(o.x + 0.5 - v.x, o.y + 0.5 - v.y) < 2.4)
      if (boat) {
        x = boat.x + 0.5
        y = boat.y + 0.35
      }
    }
    const p = worldToScreen(x, y)
    const bob = v.moving && !view.reduce ? Math.sin(now / 140 + v.id) * view.cell * 0.05 : 0
    const alpha = clamp(v.fade ?? 1, 0, 1)
    c.save()
    c.globalAlpha = alpha
    c.fillStyle = 'rgba(50,40,20,0.18)'
    c.beginPath()
    c.ellipse(p.x, p.y + 2, view.cell * 0.16, view.cell * 0.06, 0, 0, Math.PI * 2)
    c.fill()
    const h = view.cell * 0.98
    c.strokeStyle = '#3a3128'
    c.lineWidth = 1.4
    c.beginPath()
    c.moveTo(p.x - 2, p.y - h * 0.15 + bob)
    c.lineTo(p.x - 3, p.y + bob)
    c.moveTo(p.x + 2, p.y - h * 0.15 + bob)
    c.lineTo(p.x + 3, p.y + bob)
    c.stroke()
    c.fillStyle = v.shirt
    roundRect(c, p.x - view.cell * 0.09, p.y - h * 0.52 + bob, view.cell * 0.18, h * 0.32, 3)
    c.fill()
    c.fillStyle = '#f0c7a4'
    c.beginPath()
    c.arc(p.x, p.y - h * 0.62 + bob, view.cell * 0.09, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = v.hair
    c.beginPath()
    c.arc(p.x, p.y - h * 0.68 + bob, view.cell * 0.09, Math.PI, 0)
    c.fill()
    if (season === 3) {
      c.strokeStyle = '#c4543c'
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(p.x - 3, p.y - h * 0.48 + bob)
      c.lineTo(p.x + 3, p.y - h * 0.48 + bob)
      c.stroke()
    }
    c.restore()
  }

  function drawGrade(game, tod, season) {
    const night = nightAlpha(tod)
    if (night > 0.02) {
      ctx.fillStyle = `rgba(18, 32, 58, ${night})`
      ctx.fillRect(0, 0, view.cssW, view.cssH)
    }
    let warm = 0
    if (tod > 0.05 && tod < 0.16) warm = (1 - Math.abs(tod - 0.1) / 0.08) * 0.16
    if (tod > 0.55 && tod < 0.76) warm = (1 - Math.abs(tod - 0.66) / 0.12) * 0.2
    if (warm > 0.02) {
      ctx.fillStyle = `rgba(255, 150, 80, ${warm})`
      ctx.fillRect(0, 0, view.cssW, view.cssH)
    }
    if (season === 3 && night < 0.2) {
      ctx.fillStyle = 'rgba(220, 230, 240, 0.08)'
      ctx.fillRect(0, 0, view.cssW, view.cssH)
    }
  }

  function drawLights(game, tod) {
    const night = nightAlpha(tod)
    if (night < 0.08) return
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (const obj of game.objects) {
      if (obj.type !== 'lantern') continue
      const p = worldToScreen(obj.x + 0.5, obj.y + 0.2)
      const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, view.cell * 2.6)
      g.addColorStop(0, `rgba(255, 190, 90, ${0.45 * night * 2})`)
      g.addColorStop(1, 'rgba(255, 170, 70, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(p.x, p.y, view.cell * 2.6, 0, Math.PI * 2)
      ctx.fill()
    }
    for (const house of game.houses) {
      if (house.progress < 1) continue
      const p = worldToScreen(house.x + 1, house.y + 0.85)
      const g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, view.cell * 1.8)
      g.addColorStop(0, `rgba(255, 200, 110, ${0.35 * Math.min(1, night * 2)})`)
      g.addColorStop(1, 'rgba(255, 180, 80, 0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(p.x, p.y, view.cell * 1.8, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  function drawParticles(dt, now) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]
      p.life += dt
      if (p.life > p.max) {
        particles.splice(i, 1)
        continue
      }
      if (p.kind === 'fly') {
        p.x += Math.sin(now / 300 + p.life * 4) * dt * 0.4
        p.y += Math.cos(now / 280 + p.x) * dt * 0.3
      } else if (p.kind === 'leaf' || p.kind === 'petal') {
        p.x += p.vx * dt + Math.sin(now / 400 + p.y) * dt * 0.3
        p.y += p.vy * dt
      } else if (p.kind === 'snow') {
        p.x += p.vx * dt
        p.y += p.vy * dt
      } else {
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vy += dt * 0.6
      }
      const s = worldToScreen(p.x, p.y)
      const fade = 1 - p.life / p.max
      ctx.globalAlpha = Math.max(0, fade)
      ctx.fillStyle = css(p.color)
      ctx.beginPath()
      ctx.arc(s.x, s.y, p.size, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
    }
  }

  function drawOverlay(game, ui, now) {
    if (ui.selection) {
      let x = 0
      let y = 0
      let r = view.cell * 0.6
      if (ui.selection.kind === 'villager') {
        const v = game.villagers.find((p) => p.id === ui.selection.id)
        if (v) {
          x = v.x
          y = v.y
          r = view.cell * 0.55
        }
      } else {
        const h = game.houses.find((p) => p.id === ui.selection.id)
        if (h) {
          x = h.x + 1
          y = h.y + 1
          r = view.cell * 1.1
        }
      }
      const p = worldToScreen(x, y)
      ctx.strokeStyle = 'rgba(255, 244, 220, 0.9)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
      ctx.stroke()
    }
    if (ui.ghost) {
      const p = worldToScreen(ui.ghost.x + 0.5, ui.ghost.y + 0.5)
      ctx.fillStyle = ui.ghost.ok ? 'rgba(120, 170, 90, 0.35)' : 'rgba(180, 70, 50, 0.3)'
      ctx.beginPath()
      ctx.arc(p.x, p.y, view.cell * 0.42, 0, Math.PI * 2)
      ctx.fill()
    }
    if (!game.didDig) {
      const p = worldToScreen(game.spring.x + 0.5, game.spring.y + 0.5)
      const pulse = view.reduce ? 0.5 : 0.35 + Math.sin(now / 280) * 0.15
      ctx.strokeStyle = `rgba(255,255,255,${0.4 + pulse})`
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(p.x, p.y, view.cell * (0.7 + pulse), 0, Math.PI * 2)
      ctx.stroke()
      const travel = view.reduce ? 0.4 : (Math.sin(now / 600) * 0.5 + 0.5)
      const tip = worldToScreen(game.spring.x + 0.5, game.spring.y + 1.2 + travel * 3)
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(p.x, p.y + view.cell * 0.4)
      ctx.lineTo(tip.x, tip.y)
      ctx.stroke()
      ctx.fillStyle = 'rgba(255,255,255,0.9)'
      ctx.beginPath()
      ctx.arc(tip.x, tip.y, view.cell * 0.12, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  function vignette() {
    const g = ctx.createRadialGradient(view.cssW / 2, view.cssH / 2, view.cssW * 0.3, view.cssW / 2, view.cssH / 2, view.cssW * 0.78)
    g.addColorStop(0, 'rgba(0,0,0,0)')
    g.addColorStop(1, 'rgba(40, 24, 10, 0.1)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, view.cssW, view.cssH)
  }

  return { resize, draw, screenToWorld, worldToScreen, zoomBy, panBy, resetZoom, burst, view }
}

function nightAlpha(t) {
  if (t >= 0.14 && t < 0.58) return 0
  if (t >= 0.58 && t < 0.74) return ((t - 0.58) / 0.16) * 0.34
  if (t >= 0.74) return 0.34
  if (t < 0.05) return 0.32
  return 0.32 * (1 - (t - 0.05) / 0.09)
}

function asleepInside(game, v) {
  if (v.state !== 'sleep') return false
  const house = game.houses.find((h) => h.id === v.houseId)
  if (!house) return false
  return Math.hypot(v.x - (house.x + 1), v.y - (house.y + 1)) < 1.45
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

export function skyColor(phase, season) {
  if (phase === 'night') return '#1c2836'
  if (phase === 'dusk') return '#d89a72'
  if (phase === 'dawn') return '#e7b094'
  if (season === 3) return '#d5d3c6'
  return '#6e8f54'
}
