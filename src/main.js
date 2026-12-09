import './style.css'
import { createRenderer } from './render.js'
import { readSave, writeSave, hydrate, serialize } from './save.js'
import { paintSegment } from './input.js'
import {
  CELL,
  LEVELS,
  applyBrush,
  createWorld,
  goalProgress,
  isNight,
  placeSpring,
  restore,
  snapshot,
  step
} from './sim.js'

const NAMES = [
  'La prima sorgente',
  'Le rive fiorite',
  'Il villaggio',
  'Il mulino',
  'La cascata',
  'Il bosco',
  'La valle innevata',
  'La valle verde'
]
const ADVICE = [
  'Scava dalla sorgente fino al cerchio azzurro: è la conca del laghetto. Tieni premuto per approfondire.',
  'Scava un ruscello fuori dalla piccola oasi. Le nuove rive umide fanno crescere 20 piante: prima canne, poi cespugli e alberi.',
  'Porta il fiume nel deserto e spiana le rive asciutte. Ogni 12 secondi può arrivare una famiglia, se trova spazio.',
  'Scava un canale in discesa: il mulino compare accanto a una corrente abbastanza forte.',
  'Scava un canale continuo dalla sorgente fino al bordo della tavola. L’acqua trabocca e forma una cascata.',
  'Irriga rive ampie e aspetta: gli alberi hanno bisogno di circa 48 secondi di umidità continua e spazio.',
  'Collega la sorgente al cerchio azzurro nel prato innevato. La conca si riempirà d’acqua.',
  'Ramifica il ruscello per irrigare più terreno: fai rinverdire il 18% della valle fuori dall’oasi iniziale.'
]
const TOOL_LABELS = {
  dig: 'Scava',
  mound: 'Alza',
  smooth: 'Leviga',
  plateau: 'Spiana',
  rain: 'Pioggia',
  sun: 'Sole · asciuga',
  spring: 'Sorgente'
}
const canvas = document.querySelector('#view')
const renderer = createRenderer(canvas)
let world
try {
  world = hydrate(readSave())
} catch {
  world = createWorld(1)
}
const ui = { tool: 'dig', size: 1.6, strength: 1.15 }
const pointers = new Map()
let lastHit = null,
  pinch = null,
  gesture = false,
  strokeSnapshot = null
let replayState = null
let saveAt = 0,
  progressAt = -1,
  progress = 0,
  hintUntil = performance.now() + 18000
const undo = []
const $ = (selector) => document.querySelector(selector)
const select = $('#levelSelect')
LEVELS.forEach((level, i) =>
  select.add(new Option(`${i + 1} · ${NAMES[i]}`, String(i)))
)
select.value = String(world.levelIndex)
$('#size').addEventListener('input', (e) => {
  ui.size = Number(e.target.value)
})
$('#strength').addEventListener('input', (e) => {
  ui.strength = Number(e.target.value)
})
function selectTool(tool) {
  ui.tool = tool
  document
    .querySelectorAll('#tools button')
    .forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool))
    )
  $('#toolLabel').textContent = TOOL_LABELS[tool]
  lastHit = null
}
document.querySelectorAll('#tools button').forEach((button) => {
  const name = TOOL_LABELS[button.dataset.tool]
  button.title = name
  const label = document.createElement('span')
  label.textContent = name
  button.append(label)
  button.addEventListener('click', () => selectTool(button.dataset.tool))
})
function clearPointers() {
  pointers.clear()
  lastHit = null
  pinch = null
  gesture = false
  strokeSnapshot = null
  renderer.setBrush(null, ui.size, false)
}
function finishStroke() {
  if (strokeSnapshot) {
    undo.push(strokeSnapshot)
    if (undo.length > 12) undo.shift()
  }
  strokeSnapshot = null
}
function saveCurrent() {
  return writeSave(replayState?.original || world)
}
function showHint() {
  hintUntil = performance.now() + 22000
}
function switchWorld(next) {
  clearPointers()
  world = next
  replayState = null
  undo.length = 0
  progressAt = -1
  select.value = String(world.levelIndex)
  selectTool('dig')
  renderer.resetCamera()
  showHint()
  saveCurrent()
}
function startLevel(index, seed) {
  saveCurrent()
  const saved = seed == null ? readSave(index) : null
  let next
  try {
    next = saved
      ? hydrate(saved)
      : createWorld(seed ?? (world.seed + index * 1013) >>> 0, index)
  } catch {
    next = createWorld(seed ?? 1, index)
  }
  switchWorld(next)
}
select.addEventListener('change', () => startLevel(Number(select.value)))
$('#complete').addEventListener('click', () => {
  if (goalProgress(world) < 1 || replayState) return
  if (world.levelIndex < LEVELS.length - 1) startLevel(world.levelIndex + 1)
})
$('#replay').addEventListener('click', () => {
  if (replayState) {
    world = replayState.original
    replayState = null
    return
  }
  if (!world.history.length) return
  finishStroke()
  clearPointers()
  replayState = {
    original: world,
    events: world.history.slice(),
    cursor: 0,
    clock: 0
  }
  world = createWorld(world.seed, world.levelIndex)
  world.replaying = true
})
$('#restart').addEventListener('click', () => {
  const original = replayState?.original || world
  const before = serialize(original)
  switchWorld(createWorld(original.seed, original.levelIndex))
  undo.push(before)
})
$('#undo').addEventListener('click', () => {
  if (!undo.length || replayState) return
  world = hydrate(undo.pop())
  clearPointers()
  progressAt = -1
  saveCurrent()
})
$('#camera').addEventListener('click', () => renderer.resetCamera())
$('#help').addEventListener('click', showHint)
$('#hint').addEventListener('click', () => {
  hintUntil = 0
})
window.addEventListener('keydown', (e) => {
  if (/INPUT|SELECT/.test(e.target.tagName)) return
  const index = '1234567'.indexOf(e.key)
  if (index >= 0)
    selectTool(document.querySelectorAll('#tools button')[index].dataset.tool)
  if (e.key === 'Escape') {
    clearPointers()
    if (replayState) {
      world = replayState.original
      replayState = null
    }
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
    e.preventDefault()
    $('#undo').click()
  }
})
function mode(e) {
  return e.shiftKey
    ? 'pan'
    : e.button === 1 || e.button === 2
      ? 'orbit'
      : 'tool'
}
function fingers(a, b) {
  return {
    dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    ang: Math.atan2(b.y - a.y, b.x - a.x),
    mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }
}
function angleDelta(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b))
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault())
canvas.addEventListener('pointerdown', (e) => {
  if (replayState) return
  canvas.setPointerCapture(e.pointerId)
  const point = {
    x: e.clientX,
    y: e.clientY,
    mode: mode(e),
    deferUntil: e.pointerType === 'touch' ? performance.now() + 140 : 0
  }
  pointers.set(e.pointerId, point)
  if (pointers.size >= 2) {
    finishStroke()
    gesture = true
    lastHit = null
    const [a, b] = [...pointers.values()]
    pinch = fingers(a, b)
    return
  }
  gesture = false
  if (point.mode === 'tool') {
    strokeSnapshot = serialize(world)
    if (ui.tool !== 'spring') {
      if (point.deferUntil) lastHit = renderer.pick(point.x, point.y)
      else paintAt(point, 0.16)
    }
  }
})
canvas.addEventListener('pointermove', (e) => {
  const previous = pointers.get(e.pointerId)
  const point = {
    ...previous,
    x: e.clientX,
    y: e.clientY,
    mode: previous?.mode || mode(e)
  }
  if (!previous) {
    const hit = renderer.pick(point.x, point.y)
    renderer.setBrush(hit, ui.size, !!hit, ui.tool)
    return
  }
  pointers.set(e.pointerId, point)
  if (pointers.size >= 2 && pinch) {
    const [a, b] = [...pointers.values()],
      next = fingers(a, b)
    renderer.orbitBy(angleDelta(next.ang, pinch.ang), 0)
    renderer.zoomBy(next.dist / pinch.dist)
    renderer.panBy(next.mid.x - pinch.mid.x, next.mid.y - pinch.mid.y)
    pinch = next
    return
  }
  if (gesture) return
  if (point.mode === 'orbit')
    renderer.orbitBy(
      -(point.x - previous.x) * 0.008,
      (point.y - previous.y) * 0.005
    )
  else if (point.mode === 'pan')
    renderer.panBy(point.x - previous.x, point.y - previous.y)
  else if (
    ui.tool !== 'spring' &&
    (!point.deferUntil || performance.now() >= point.deferUntil)
  )
    paintAt(point, 0)
})
function paintAt(point, dt) {
  const hit = renderer.pick(point.x, point.y)
  renderer.setBrush(hit, ui.size, !!hit, ui.tool)
  if (!hit) {
    lastHit = null
    return
  }
  // Pointer moves fill gaps; the frame clock continues the tool while held still.
  if (
    dt > 0 ||
    !lastHit ||
    Math.hypot(lastHit.x - hit.x, lastHit.z - hit.z) > 0.05
  )
    paintSegment(world, lastHit, hit, ui.tool, ui.size, ui.strength, dt)
  lastHit = hit
}
canvas.addEventListener('pointerup', (e) => {
  const point = pointers.get(e.pointerId)
  if (point?.mode === 'tool' && !gesture && !replayState) {
    if (ui.tool === 'spring') {
      const hit = renderer.pick(e.clientX, e.clientY)
      if (hit) placeSpring(world, hit.x, hit.z)
    } else paintAt({ x: e.clientX, y: e.clientY }, point.deferUntil ? 0.16 : 0)
    finishStroke()
  }
  pointers.delete(e.pointerId)
  lastHit = null
  // A remaining finger after a two-finger gesture must not start digging.
  if (!pointers.size) {
    gesture = false
    pinch = null
  }
  if (canvas.hasPointerCapture(e.pointerId))
    canvas.releasePointerCapture(e.pointerId)
})
canvas.addEventListener('pointercancel', () => {
  finishStroke()
  clearPointers()
})
window.addEventListener('blur', () => {
  finishStroke()
  clearPointers()
})
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    renderer.zoomBy(e.deltaY > 0 ? 0.92 : 1.08)
  },
  { passive: false }
)
function replay(dt) {
  const state = replayState
  const end = state.clock + dt * 6
  while (
    state.cursor < state.events.length &&
    state.events[state.cursor].t <= end
  ) {
    const event = state.events[state.cursor++]
    if (event.t > state.clock) step(world, event.t - state.clock)
    state.clock = Math.max(state.clock, event.t)
    if (event.tool === 'spring') placeSpring(world, event.x, event.z)
    else
      applyBrush(
        world,
        event.x,
        event.z,
        event.tool,
        event.radius,
        event.strength,
        event.dt
      )
  }
  step(world, Math.max(0, end - state.clock))
  state.clock = end
  const last = state.events.at(-1)?.t || 0
  if (end > last + 3) {
    world = state.original
    replayState = null
    progressAt = -1
  }
}
function detail() {
  const level = LEVELS[world.levelIndex]
  if (level.kind === 'plants')
    return `${world.plants.filter((p) => p.born >= 0).length} / ${level.count} nuove piante`
  if (level.kind === 'trees')
    return `${world.plants.filter((p) => p.kind === 'tree' && p.born >= 0).length} / ${level.count} nuovi alberi`
  if (level.kind === 'houses')
    return `${world.houses.length} / ${level.count} famiglie`
  if (level.kind === 'grass')
    return `${Math.round(progress * 18)}% / 18% di nuova erba`
  return `${Math.round(progress * 100)}%`
}
let last = performance.now()
function frame(now) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000))
  last = now
  if (!document.hidden) {
    if (replayState) replay(dt)
    else {
      const point = [...pointers.values()][0]
      if (
        point?.mode === 'tool' &&
        !gesture &&
        ui.tool !== 'spring' &&
        (!point.deferUntil || now >= point.deferUntil)
      )
        paintAt(point, dt)
      step(world, dt)
    }
  }
  if (now - progressAt > 200 || progressAt < 0) {
    progress = goalProgress(world)
    progressAt = now
  }
  $('#peopleCount').textContent = String(world.stats.people)
  $('#barFill').style.width = `${Math.round(progress * 100)}%`
  $('#progressText').textContent = detail()
  $('#goalText').textContent = replayState
    ? 'La tua valle, dall’inizio…'
    : world.goal
  const ready = progress >= 1 && !replayState
  $('#complete').disabled = !ready || world.levelIndex === 7
  $('#complete').classList.toggle('ready', ready)
  $('#complete').textContent =
    world.levelIndex === 7 && ready
      ? 'Percorso completato'
      : ready
        ? 'Prossima isola →'
        : 'Obiettivo in corso'
  $('#replay').textContent = replayState ? 'Torna al gioco' : 'Rivedi'
  $('#replay').disabled = !replayState && !world.history.length
  $('#undo').disabled = !undo.length || !!replayState
  $('#hint').hidden = now > hintUntil || !!replayState
  $('#hintText').textContent = ADVICE[world.levelIndex]
  renderer.setHint(null)
  document.body.dataset.night = isNight(world) ? '1' : '0'
  renderer.resize()
  renderer.render(world, now / 1000)
  if (now - saveAt > 4000 && !replayState) {
    $('#saveStatus').hidden = saveCurrent()
    saveAt = now
  }
  requestAnimationFrame(frame)
}
selectTool('dig')
requestAnimationFrame(frame)
window.addEventListener('resize', () => renderer.resize())
window.addEventListener('pagehide', saveCurrent)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    finishStroke()
    clearPointers()
    saveCurrent()
  }
})
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const scope = new URL(import.meta.env.BASE_URL, location.href)
    navigator.serviceWorker
      .register(new URL('sw.js', scope).href, { scope: scope.href })
      .catch(() => {})
  })
}
window.__fiorivalle = {
  get world() {
    return world
  },
  set world(next) {
    world = next
    progressAt = -1
  },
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
