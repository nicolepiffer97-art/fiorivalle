import './style.css'
import { createRenderer } from './render.js'
import { readSave, writeSave, hydrate } from './save.js'
import { applyBrush, createWorld, isNight, placeSpring, progressOf, restore, snapshot, step } from './sim.js'

const canvas = document.querySelector('#view')
const renderer = createRenderer(canvas)
const saved = readSave()
let world = createWorld((Math.random() * 0xffffffff) >>> 0 || 1)
if (saved) {
  try { world = hydrate(saved) } catch { world = createWorld(1) }
}

const ui = {
  tool: 'dig',
  size: 1.6,
  strength: 1.15
}
let painting = false
let lastPoint = null
const pointers = new Map()
let pinch = null
let saveAt = 0
const initial = snapshot(world)

const peopleEl = document.querySelector('#peopleCount')
const barEl = document.querySelector('#barFill')
const sizeEl = document.querySelector('#size')
const strengthEl = document.querySelector('#strength')

function resize() {
  renderer.resize()
}
window.addEventListener('resize', resize)
resize()

function selectTool(tool) {
  ui.tool = tool
  for (const button of document.querySelectorAll('#tools button')) {
    button.setAttribute('aria-pressed', String(button.dataset.tool === tool))
  }
}
document.querySelectorAll('#tools button').forEach((button) => {
  button.addEventListener('click', () => selectTool(button.dataset.tool))
})
sizeEl.addEventListener('input', () => { ui.size = Number(sizeEl.value) })
strengthEl.addEventListener('input', () => { ui.strength = Number(strengthEl.value) })
document.querySelector('#complete').addEventListener('click', () => beginReplay())
window.addEventListener('keydown', (event) => {
  const index = '1234567'.indexOf(event.key)
  if (index >= 0) selectTool(document.querySelectorAll('#tools button')[index].dataset.tool)
})
canvas.addEventListener('contextmenu', (event) => event.preventDefault())

function clientPoint(event) {
  return { x: event.clientX, y: event.clientY, id: event.pointerId, button: event.button }
}

canvas.addEventListener('pointerdown', (event) => {
  if (world.replaying) return
  canvas.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, clientPoint(event))
  if (pointers.size === 2) {
    painting = false
    const [a, b] = [...pointers.values()]
    pinch = { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
    return
  }
  if (event.button === 2) {
    painting = false
    lastPoint = clientPoint(event)
    return
  }
  painting = true
  lastPoint = clientPoint(event)
  strokeAt(event.clientX, event.clientY, 1 / 30, event.type === 'pointerdown')
})

canvas.addEventListener('pointermove', (event) => {
  if (!pointers.has(event.pointerId)) {
    const hover = renderer.pick(event.clientX, event.clientY)
    renderer.setBrush(hover, ui.size, !!hover && ui.tool !== 'spring')
    return
  }
  pointers.set(event.pointerId, clientPoint(event))
  if (pointers.size >= 2 && pinch) {
    const [a, b] = [...pointers.values()]
    const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    renderer.zoomBy(dist / pinch.dist)
    renderer.panBy(mid.x - pinch.mid.x, mid.y - pinch.mid.y)
    pinch = { dist, mid }
    return
  }
  const point = pointers.get(event.pointerId)
  if (point.button === 2) {
    renderer.panBy(event.clientX - lastPoint.x, event.clientY - lastPoint.y)
    lastPoint = clientPoint(event)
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
  pointers.delete(event.pointerId)
  if (pointers.size < 2) pinch = null
  if (event.button !== 2 && ui.tool === 'spring') {
    const hit = renderer.pick(event.clientX, event.clientY)
    if (hit) placeSpring(world, hit.x, hit.z)
  }
  painting = pointers.size > 0
}

function strokeAt(clientX, clientY, dt, tap) {
  const hit = renderer.pick(clientX, clientY)
  renderer.setBrush(hit, ui.size, !!hit)
  if (!hit || ui.tool === 'spring') return
  applyBrush(world, hit.x, hit.z, ui.tool, ui.size, ui.strength * (tap ? 0.45 : 1), dt)
}

function beginReplay() {
  if (world.replaying) return
  const history = world.history.slice()
  const seed = world.seed
  const fresh = createWorld(seed)
  fresh.history = history
  fresh.replaying = true
  fresh._clock = 0
  fresh._replay = history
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
  if (t1 > last + 1.5) world.replaying = false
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
  barEl.style.width = `${Math.round(progressOf(world) * 100)}%`
  document.body.dataset.night = isNight(world) ? '1' : '0'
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
  snapshot,
  restore
}
void initial
