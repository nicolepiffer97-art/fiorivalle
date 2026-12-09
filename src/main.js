import './style.css'
import { createRenderer } from './render.js'
import { readSave, writeSave, hydrate } from './save.js'
import { CELL, LEVELS, applyBrush, createWorld, goalProgress, isNight, placeSpring, restore, snapshot, step } from './sim.js'

const TOOL_LABELS = {
  dig: '1 Scava',
  mound: '2 Alza',
  smooth: '3 Leviga',
  plateau: '4 Spiana',
  rain: '5 Pioggia',
  sun: "6 Sole – asciuga l'acqua",
  spring: '7 Sorgente'
}
const HINTS = [
  'Trascina per scavare un canale dalla sorgente',
  "L'acqua scorre in basso",
  'Vicino all\'acqua crescono le piante: aspetta qualche secondo',
  "Dove c'è terra piatta vicino all'acqua arrivano le famiglie"
]
const HINT_KEY = 'fiorivalle-hints'

const canvas = document.querySelector('#view')
const renderer = createRenderer(canvas)
const saved = readSave()
let world = createWorld((Math.random() * 0xffffffff) >>> 0 || 1)
if (saved) {
  try { world = hydrate(saved) } catch { world = createWorld(1) }
}

const ui = { tool: 'dig', size: 1.6, strength: 1.15 }
let painting = false
let lastPoint = null
const pointers = new Map()
let pinch = null
let saveAt = 0
let advanceAfter = false
let hintStep = Number(localStorage.getItem(HINT_KEY) ?? 0)
if (!Number.isFinite(hintStep)) hintStep = 0
let hintSince = performance.now()
const initial = snapshot(world)

const peopleEl = document.querySelector('#peopleCount')
const barEl = document.querySelector('#barFill')
const sizeEl = document.querySelector('#size')
const strengthEl = document.querySelector('#strength')
const goalEl = document.querySelector('#goalText')
const completeEl = document.querySelector('#complete')
const hintEl = document.querySelector('#hint')
const hintText = document.querySelector('#hintText')
const toolLabel = document.querySelector('#toolLabel')

function resize() {
  renderer.resize()
}
window.addEventListener('resize', resize)
resize()

function showToolLabel(tool) {
  toolLabel.textContent = TOOL_LABELS[tool] || ''
  toolLabel.classList.remove('show')
  void toolLabel.offsetWidth
  toolLabel.classList.add('show')
}

function selectTool(tool) {
  ui.tool = tool
  for (const button of document.querySelectorAll('#tools button')) {
    button.setAttribute('aria-pressed', String(button.dataset.tool === tool))
  }
  showToolLabel(tool)
}
document.querySelectorAll('#tools button').forEach((button) => {
  button.addEventListener('click', () => selectTool(button.dataset.tool))
})
sizeEl.addEventListener('input', () => { ui.size = Number(sizeEl.value) })
strengthEl.addEventListener('input', () => { ui.strength = Number(strengthEl.value) })
completeEl.addEventListener('click', () => beginReplay())
document.querySelector('#help').addEventListener('click', () => setHint(0))
hintEl.addEventListener('click', () => setHint(hintStep + 1))
window.addEventListener('keydown', (event) => {
  const index = '1234567'.indexOf(event.key)
  if (index >= 0) selectTool(document.querySelectorAll('#tools button')[index].dataset.tool)
})
canvas.addEventListener('contextmenu', (event) => event.preventDefault())
showToolLabel('dig')

function clientPoint(event) {
  const mode = event.shiftKey ? 'pan' : (event.button === 1 || event.button === 2) ? 'orbit' : 'tool'
  return { x: event.clientX, y: event.clientY, id: event.pointerId, button: event.button, mode }
}
function fingerGesture(a, b) {
  return {
    dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    ang: Math.atan2(b.y - a.y, b.x - a.x),
    mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }
}
function angleDelta(next, prev) {
  let d = next - prev
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

canvas.addEventListener('pointerdown', (event) => {
  if (world.replaying) return
  canvas.setPointerCapture(event.pointerId)
  const point = clientPoint(event)
  pointers.set(event.pointerId, point)
  if (pointers.size >= 2) {
    painting = false
    const [a, b] = [...pointers.values()]
    pinch = fingerGesture(a, b)
    return
  }
  if (point.mode !== 'tool') {
    painting = false
    lastPoint = point
    return
  }
  painting = true
  lastPoint = point
  strokeAt(event.clientX, event.clientY, 1 / 30, true)
})

canvas.addEventListener('pointermove', (event) => {
  if (!pointers.has(event.pointerId)) {
    const hover = renderer.pick(event.clientX, event.clientY)
    renderer.setBrush(hover, ui.size, !!hover, ui.tool)
    return
  }
  pointers.set(event.pointerId, { ...pointers.get(event.pointerId), x: event.clientX, y: event.clientY })
  if (pointers.size >= 2 && pinch) {
    const [a, b] = [...pointers.values()]
    const next = fingerGesture(a, b)
    renderer.orbitBy(angleDelta(next.ang, pinch.ang), 0)
    renderer.zoomBy(next.dist / pinch.dist)
    renderer.panBy(next.mid.x - pinch.mid.x, next.mid.y - pinch.mid.y)
    pinch = next
    return
  }
  const point = pointers.get(event.pointerId)
  if (point.mode === 'orbit') {
    renderer.orbitBy(-(event.clientX - lastPoint.x) * 0.008, (event.clientY - lastPoint.y) * 0.005)
    lastPoint = { ...point, x: event.clientX, y: event.clientY }
    return
  }
  if (point.mode === 'pan') {
    renderer.panBy(event.clientX - lastPoint.x, event.clientY - lastPoint.y)
    lastPoint = { ...point, x: event.clientX, y: event.clientY }
    return
  }
  if (!painting) return
  strokeAt(event.clientX, event.clientY, 1 / 40, false)
})

canvas.addEventListener('pointerup', (event) => endPointer(event))
canvas.addEventListener('pointercancel', (event) => endPointer(event))
canvas.addEventListener('wheel', (event) => {
  event.preventDefault()
  renderer.zoomBy(event.deltaY > 0 ? 0.92 : 1.08)
}, { passive: false })

function endPointer(event) {
  const point = pointers.get(event.pointerId)
  pointers.delete(event.pointerId)
  if (pointers.size < 2) pinch = null
  if (point && point.mode === 'tool' && ui.tool === 'spring') {
    const hit = renderer.pick(event.clientX, event.clientY)
    if (hit) placeSpring(world, hit.x, hit.z)
  }
  painting = [...pointers.values()].some((item) => item.mode === 'tool')
}

function strokeAt(clientX, clientY, dt, tap) {
  const hit = renderer.pick(clientX, clientY)
  renderer.setBrush(hit, ui.size, !!hit, ui.tool)
  if (!hit || ui.tool === 'spring') return
  applyBrush(world, hit.x, hit.z, ui.tool, ui.size, ui.strength * (tap ? 0.55 : 1), dt)
}

function beginReplay() {
  if (world.replaying) return
  advanceAfter = goalProgress(world) >= 0.999
  const history = world.history.slice()
  const fresh = createWorld(world.seed, world.levelIndex || 0)
  fresh.history = history
  fresh.replaying = true
  fresh._clock = 0
  fresh._replay = history
  fresh._advance = advanceAfter
  world = fresh
  window.__fiorivalle.world = world
}

function replay(dt) {
  const speed = 8
  const t0 = world._clock
  const t1 = t0 + dt * speed
  for (const event of world._replay) {
    if (event.t <= t0 || event.t > t1) continue
    if (event.tool === 'spring') placeSpring(world, event.x, event.z)
    else applyBrush(world, event.x, event.z, event.tool, event.radius, event.strength, event.dt || dt)
  }
  step(world, dt * speed)
  world._clock = t1
  const last = world._replay.length ? world._replay[world._replay.length - 1].t : 0
  if (t1 > last + 1.2) {
    const advance = world._advance
    const level = world.levelIndex || 0
    world.replaying = false
    if (advance) startLevel(level + 1 < LEVELS.length ? level + 1 : 0, level + 1 < LEVELS.length ? undefined : ((Math.random() * 0xffffffff) >>> 0 || 1))
  }
}

function startLevel(index, seed = (Math.random() * 0xffffffff) >>> 0 || 1) {
  world = createWorld(seed, index)
  window.__fiorivalle.world = world
  writeSave(world)
}

function setHint(step) {
  hintStep = step
  hintSince = performance.now()
  localStorage.setItem(HINT_KEY, String(step))
}

function waterHasRun() {
  const s = world.springs[0]
  for (let i = 0; i < world.w.length; i += 2) {
    if (world.w[i] < 0.04) continue
    const x = i % 64
    const z = (i / 64) | 0
    if (Math.hypot(x - s.ix, z - s.iz) * CELL > 5.4) return true
  }
  return false
}

function hintSpot() {
  const s = world.springs[0]
  const t = world.target
  if (hintStep <= 0) return { x: (s.ix + 2.2) * CELL, z: (s.iz + 0.4) * CELL }
  if (hintStep === 1) {
    if (t) return { x: ((s.ix + t.ix) * 0.5) * CELL, z: ((s.iz + t.iz) * 0.5) * CELL }
    return { x: (s.ix + 8) * CELL, z: s.iz * CELL }
  }
  if (hintStep === 2) return { x: s.ix * CELL + 2.4, z: s.iz * CELL + 1.6 }
  return { x: s.ix * CELL + 3.6, z: s.iz * CELL - 1.8 }
}

function updateHint() {
  if (hintStep === 0 && world.history.some((event) => event.tool === 'dig' || event.tool === 'mound' || event.tool === 'smooth')) setHint(1)
  else if (hintStep === 1 && waterHasRun()) setHint(2)
  else if (hintStep === 2 && world.plants.some((plant) => plant.born >= 0)) setHint(3)
  else if (hintStep === 3 && (world.houses.length > 0 || performance.now() - hintSince > 12000)) setHint(4)
  if (hintStep >= HINTS.length) {
    hintEl.hidden = true
    renderer.setHint(null)
    return
  }
  hintEl.hidden = false
  hintText.textContent = HINTS[hintStep]
  renderer.setHint(hintSpot())
}

let last = performance.now()
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  resize()
  if (!document.hidden) {
    if (world.replaying) replay(dt)
    else step(world, dt)
  }
  peopleEl.textContent = String(world.stats.people)
  const progress = goalProgress(world)
  barEl.style.width = `${Math.round(progress * 100)}%`
  goalEl.textContent = world.replaying ? 'Si rivede la valle…' : (world.goal || '')
  completeEl.classList.toggle('ready', progress >= 0.999 && !world.replaying)
  document.body.dataset.night = isNight(world) ? '1' : '0'
  if (!world.replaying) updateHint()
  else renderer.setHint(null)
  renderer.render(world, now / 1000)
  if (now - saveAt > 4000 && !world.replaying) {
    writeSave(world)
    saveAt = now
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
window.addEventListener('pagehide', () => writeSave(world))

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const scopeUrl = new URL(import.meta.env.BASE_URL, window.location.href)
    navigator.serviceWorker.register(new URL('sw.js', scopeUrl).href, { scope: scopeUrl.href }).catch(() => {})
  })
}

window.__fiorivalle = {
  get world() { return world },
  set world(next) { world = next },
  renderer,
  step,
  applyBrush,
  placeSpring,
  createWorld,
  goalProgress,
  snapshot,
  restore,
  startLevel
}
void initial
