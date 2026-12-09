import './style.css'
import { GOALS, ITEMS, SEASONS, itemByType, valleyName } from './data.js'
import { createAudio } from './audio.js'
import { skyColor, createView } from './render.js'
import { clearSave, hydrate, readSave, readSoundPref, writeSave } from './save.js'
import {
  canPlace,
  createValley,
  dayNumber,
  describeVillager,
  eraseAt,
  paintSegment,
  phaseOf,
  pickAt,
  placeObject,
  pushUndo,
  seasonIndex,
  step,
  timeOfDay,
  undo,
  villagerMood
} from './sim.js'

const canvas = document.querySelector('#valley')
const view = createView(canvas)
const audio = createAudio()

const ui = {
  tool: 'dig',
  placeType: 'tree',
  ghost: null,
  selection: null,
  reduceMotion: view.view.reduce
}

let game = boot()
let saveAt = 0
let toastTimer = 0
let hudKey = ''
const pointers = new Map()
let pinch = null
let stroke = null
let painting = false
let gesture = null

const el = {
  people: document.querySelector('#peopleCount'),
  season: document.querySelector('#seasonLabel'),
  day: document.querySelector('#dayLabel'),
  houses: document.querySelector('#houseCount'),
  trees: document.querySelector('#treeCount'),
  valley: document.querySelector('#valleyName'),
  hint: document.querySelector('#hint'),
  banner: document.querySelector('#banner'),
  bannerText: document.querySelector('#bannerText'),
  toast: document.querySelector('#toast'),
  backdrop: document.querySelector('#backdrop'),
  sound: document.querySelector('#soundBtn'),
  theme: document.querySelector('meta[name="theme-color"]')
}

function boot() {
  const saved = readSave()
  if (saved) {
    try {
      return hydrate(saved)
    } catch {
      clearSave()
      queueMicrotask(() => toast('Non ho ritrovato la valle di prima: ne apro una nuova.'))
    }
  }
  const seed = (Math.random() * 0xffffffff) >>> 0
  return createValley(seed || 1)
}

function resize() {
  const rect = canvas.getBoundingClientRect()
  view.resize(rect.width, rect.height)
}
window.addEventListener('resize', resize)
resize()

if (readSoundPref()) {
  audio.setEnabled(true)
  el.sound.setAttribute('aria-pressed', 'true')
}
el.valley.textContent = valleyName(game.seed)
buildItems()
renderGoals()

function pointOf(event) {
  const rect = canvas.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

function setTool(tool) {
  ui.tool = tool
  ui.ghost = null
  for (const button of document.querySelectorAll('.tool[data-tool]')) {
    button.setAttribute('aria-pressed', String(button.dataset.tool === tool))
  }
  document.querySelector('#objectsBtn').setAttribute('aria-pressed', String(tool === 'place'))
  if (tool === 'place') {
    const item = itemByType(ui.placeType)
    el.banner.hidden = false
    el.bannerText.textContent = `Tocca la valle per posare: ${item.name}.`
    el.hint.hidden = true
  } else {
    el.banner.hidden = true
    el.hint.hidden = game.didDig
  }
}

function openSheet(id) {
  closeSheets()
  document.querySelector(id).classList.add('open')
  el.backdrop.hidden = false
}
function closeSheets() {
  for (const sheet of document.querySelectorAll('.sheet')) sheet.classList.remove('open')
  el.backdrop.hidden = true
}

function toast(text) {
  el.toast.textContent = text
  el.toast.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2800)
}

function vibrate(ms) {
  try { navigator.vibrate?.(ms) } catch { /* alcuni browser non vibrano */ }
}

function commitStroke() {
  if (stroke && stroke.length) pushUndo(game, { type: 'stroke', cells: stroke })
  stroke = null
  painting = false
}

function cancelStroke() {
  if (stroke) {
    for (const cell of stroke) {
      game.elev[cell.i] = cell.elev
      game.water[cell.i] = cell.water
      game.shown[cell.i] = cell.shown != null ? cell.shown : cell.water
    }
  }
  stroke = null
  painting = false
}

canvas.addEventListener('pointerdown', (event) => {
  if (!el.backdrop.hidden) return
  canvas.setPointerCapture(event.pointerId)
  const p = pointOf(event)
  pointers.set(event.pointerId, p)
  if (pointers.size === 2) {
    cancelStroke()
    gesture = null
    const [a, b] = [...pointers.values()]
    pinch = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }
    return
  }
  gesture = { ...p, t: performance.now() }
  stroke = []
  painting = false
})

canvas.addEventListener('pointermove', (event) => {
  const p = pointOf(event)
  if (pointers.has(event.pointerId)) pointers.set(event.pointerId, p)
  if (pointers.size >= 2 && pinch) {
    const [a, b] = [...pointers.values()]
    const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    view.zoomBy(dist / pinch.dist, pinch.mid.x, pinch.mid.y)
    view.panBy(mid.x - pinch.mid.x, mid.y - pinch.mid.y)
    pinch.dist = dist
    pinch.mid = mid
    return
  }
  if (!gesture || event.pointerId !== [...pointers.keys()][0]) return
  const world = view.screenToWorld(p.x, p.y)
  if (ui.tool === 'place') {
    const x = Math.floor(world.x)
    const y = Math.floor(world.y)
    const check = canPlace(game, ui.placeType, x, y)
    ui.ghost = { x, y, ok: check.ok }
    return
  }
  if (ui.tool !== 'dig' && ui.tool !== 'fill') return
  if (!painting && Math.hypot(p.x - gesture.x, p.y - gesture.y) > 5) painting = true
  if (!painting) return
  const from = view.screenToWorld(gesture.x, gesture.y)
  paintSegment(game, from.x, from.y, world.x, world.y, ui.tool, stroke)
  gesture.x = p.x
  gesture.y = p.y
  if (Math.random() < 0.35) {
    view.burst('dig', world.x, world.y)
    audio.dig()
  }
  if (view.view.zoom > 1.05) {
    const m = 28
    let dx = 0
    let dy = 0
    if (p.x < m) dx = 6
    else if (p.x > view.view.cssW - m) dx = -6
    if (p.y < m) dy = 6
    else if (p.y > view.view.cssH - m) dy = -6
    if (dx || dy) view.panBy(dx, dy)
  }
})

canvas.addEventListener('pointerup', (event) => finishPointer(event))
canvas.addEventListener('pointercancel', (event) => finishPointer(event))
canvas.addEventListener('contextmenu', (event) => event.preventDefault())
canvas.addEventListener('wheel', (event) => {
  event.preventDefault()
  const p = pointOf(event)
  view.zoomBy(event.deltaY > 0 ? 0.92 : 1.08, p.x, p.y)
}, { passive: false })

function finishPointer(event) {
  pointers.delete(event.pointerId)
  if (pointers.size < 2) pinch = null
  if (pointers.size > 0) return
  if (!gesture) return
  const p = pointOf(event)
  const moved = Math.hypot(p.x - gesture.x, p.y - gesture.y)
  const world = view.screenToWorld(p.x, p.y)
  if (ui.tool === 'place' && moved < 12) {
    const x = Math.floor(world.x)
    const y = Math.floor(world.y)
    const result = placeObject(game, ui.placeType, x, y)
    if (!result.ok) toast(result.reason)
    else {
      audio.place()
      view.burst('place', x + 0.5, y + 0.5)
      toast(`${itemByType(ui.placeType).name} è nella valle.`)
    }
  } else if (ui.tool === 'erase' && moved < 14) {
    const result = eraseAt(game, world.x, world.y)
    if (!result.ok) toast(result.reason)
    else {
      audio.undo()
      toast('Tolto.')
    }
  } else if (!painting && moved < 10 && (ui.tool === 'dig' || ui.tool === 'fill')) {
    const picked = ui.tool === 'dig' ? pickAt(game, world.x, world.y) : null
    if (picked) openPerson(picked)
    else {
      paintSegment(game, world.x, world.y, world.x + 0.01, world.y + 0.01, ui.tool, stroke)
      commitStroke()
      view.burst('dig', world.x, world.y)
      audio.dig()
    }
  } else if (painting) {
    commitStroke()
  }
  gesture = null
  stroke = null
  painting = false
}

function openPerson(picked) {
  ui.selection = picked
  if (picked.kind === 'villager') {
    const person = game.villagers.find((v) => v.id === picked.id)
    if (!person) return
    const house = game.houses.find((h) => h.id === person.houseId)
    document.querySelector('#personName').textContent = person.name
    document.querySelector('#personMood').textContent = villagerMood(person)
    document.querySelector('#personDoing').textContent = `${person.name} ${describeVillager(person)}.`
    const mates = game.villagers.filter((v) => v.houseId === person.houseId).map((v) => v.name)
    document.querySelector('#personHome').textContent = house
      ? `Casa di ${mates.join(' e ')}.`
      : 'Non ha ancora una casa finita.'
    openSheet('#personSheet')
    return
  }
  const house = game.houses.find((h) => h.id === picked.id)
  if (!house) return
  const mates = game.villagers.filter((v) => v.houseId === house.id)
  document.querySelector('#personName').textContent = mates.length ? `Casa di ${mates.map((v) => v.name).join(' e ')}` : 'Una casa'
  document.querySelector('#personMood').textContent = house.progress < 1 ? 'In costruzione' : 'Abitata'
  document.querySelector('#personDoing').textContent = mates.length
    ? mates.map((v) => `${v.name} ${describeVillager(v)}.`).join(' ')
    : 'Le mura stanno salendo.'
  document.querySelector('#personHome').textContent = 'Il tetto è caldo, il sentiero arriva fin qui.'
  openSheet('#personSheet')
}

document.querySelectorAll('.tool[data-tool]').forEach((button) => {
  button.addEventListener('click', () => setTool(button.dataset.tool))
})
document.querySelector('#undoBtn').addEventListener('click', () => {
  if (undo(game)) {
    audio.undo()
    toast('Fatto un passo indietro.')
  } else toast('Non c’è niente da annullare.')
})
document.querySelector('#objectsBtn').addEventListener('click', () => openSheet('#objectSheet'))
document.querySelector('#goalsBtn').addEventListener('click', () => {
  renderGoals()
  openSheet('#goalSheet')
})
document.querySelector('#newBtn').addEventListener('click', () => openSheet('#confirmSheet'))
document.querySelector('#confirmNew').addEventListener('click', () => {
  const sound = audio.enabled
  const seed = (Math.random() * 0xffffffff) >>> 0 || 1
  game = createValley(seed)
  ui.selection = null
  ui.ghost = null
  setTool('dig')
  el.valley.textContent = valleyName(seed)
  writeSave(game, sound)
  closeSheets()
  toast('Una valle nuova, ancora assetata.')
})
document.querySelector('#bannerDone').addEventListener('click', () => setTool('dig'))
el.backdrop.addEventListener('click', closeSheets)
document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', closeSheets))
el.sound.addEventListener('click', () => {
  const on = !audio.enabled
  audio.setEnabled(on)
  el.sound.setAttribute('aria-pressed', String(on))
  writeSave(game, on)
  toast(on ? 'I suoni della valle sono accesi.' : 'Silenzio.')
})

window.addEventListener('keydown', (event) => {
  if (event.key === 'z' || event.key === 'Z') document.querySelector('#undoBtn').click()
  if (event.key === '1') setTool('dig')
  if (event.key === '2') setTool('fill')
  if (event.key === '3') setTool('erase')
  if (event.key === '4') openSheet('#objectSheet')
  if (event.key === 'Escape') closeSheets()
})

function buildItems() {
  const grid = document.querySelector('#itemGrid')
  for (const item of ITEMS) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'item'
    button.innerHTML = `<span class="item-icon">${icon(item.type)}</span><strong>${item.name}</strong><small>${item.desc}</small>`
    button.addEventListener('click', () => {
      ui.placeType = item.type
      for (const other of grid.children) other.classList.remove('selected')
      button.classList.add('selected')
      setTool('place')
      closeSheets()
    })
    grid.appendChild(button)
  }
}

function renderGoals() {
  const list = document.querySelector('#goalList')
  const done = GOALS.filter((goal) => game.goals[goal.id]).length
  list.innerHTML = `<p>${done} di ${GOALS.length}. Non c’è fretta.</p>` + GOALS.map((goal) => {
    const ok = !!game.goals[goal.id]
    return `<article class="goal${ok ? ' done' : ''}"><div class="mark">${ok ? '✓' : ''}</div><div><b>${goal.title}</b><span>${goal.detail}</span></div></article>`
  }).join('')
}

function icon(type) {
  const common = 'viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg"'
  const paths = {
    tree: `<svg ${common}><circle cx="24" cy="18" r="10" fill="#5e9140"/><rect x="21" y="26" width="6" height="12" rx="2" fill="#6b4428"/></svg>`,
    flowers: `<svg ${common}><circle cx="16" cy="20" r="4" fill="#f2d35c"/><circle cx="24" cy="16" r="4" fill="#f4a3c2"/><circle cx="32" cy="21" r="4" fill="#f0a05a"/><path d="M16 24v10M24 20v14M32 25v9" stroke="#3e6b34" stroke-width="2"/></svg>`,
    bridge: `<svg ${common}><path d="M8 22v14M40 22v14" stroke="#6e4528" stroke-width="3"/><path d="M8 24c8 10 24 10 32 0" stroke="#c99562" stroke-width="4" fill="none"/><path d="M10 30h28" stroke="#8a5a34" stroke-width="3"/></svg>`,
    mill: `<svg ${common}><path d="M16 34V20l8-8 8 8v14z" fill="#d9c7a4"/><path d="M14 22h20L24 10z" fill="#8e3b34"/><circle cx="34" cy="30" r="6" stroke="#6a4630" stroke-width="2"/></svg>`,
    well: `<svg ${common}><ellipse cx="24" cy="30" rx="10" ry="5" fill="#8d8478"/><ellipse cx="24" cy="30" rx="5" ry="2.5" fill="#243842"/><path d="M16 30v-10h16v10" stroke="#6e5438" stroke-width="2"/><path d="M14 20h20l-10-6z" fill="#a63d32"/></svg>`,
    boat: `<svg ${common}><path d="M10 26c2 8 26 8 28 0" fill="#8d5434"/><path d="M16 26c1 4 15 4 16 0" fill="#e7c49a"/><path d="M24 26V16" stroke="#6e4528" stroke-width="2"/><path d="M24 16l8 6H24" fill="#f4f1ea"/></svg>`,
    chickens: `<svg ${common}><ellipse cx="15" cy="30" rx="10" ry="7" fill="#f6d98a"/><circle cx="23" cy="24" r="5" fill="#ef8a3a"/><path d="M27 24h7" stroke="#c45c28" stroke-width="2.5" stroke-linecap="round"/><ellipse cx="33" cy="31" rx="9" ry="6" fill="#fff7ea"/><circle cx="40" cy="26" r="3.5" fill="#f0c14e"/></svg>`,
    sheep: `<svg ${common}><circle cx="16" cy="28" r="9" fill="#fff"/><circle cx="24" cy="22" r="7" fill="#f7f4ee"/><circle cx="30" cy="30" r="8" fill="#fff"/><circle cx="36" cy="24" r="4" fill="#3a3128"/></svg>`,
    lantern: `<svg ${common}><path d="M24 34V18" stroke="#5c4634" stroke-width="3"/><rect x="18" y="10" width="12" height="10" rx="2" fill="#ffc45a"/></svg>`,
    bench: `<svg ${common}><path d="M8 28h32M12 28v-8M36 28v-8M12 20h24" stroke="#8a5a34" stroke-width="3" stroke-linecap="round"/></svg>`,
    hive: `<svg ${common}><rect x="16" y="14" width="16" height="18" rx="6" fill="#e2b44a"/><rect x="21" y="22" width="6" height="4" fill="#6a4630"/></svg>`
  }
  return paths[type] || paths.tree
}

function updateHud() {
  const season = seasonIndex(game)
  const phase = phaseOf(timeOfDay(game))
  const people = game.villagers.length
  const houses = game.houses.filter((h) => h.progress >= 1).length
  const key = `${people}|${houses}|${game.stats.trees}|${dayNumber(game)}|${season}|${phase}|${game.didDig}`
  if (key === hudKey) return
  hudKey = key
  el.people.textContent = String(people)
  el.season.textContent = SEASONS[season]
  el.day.textContent = `Giorno ${dayNumber(game)}`
  el.houses.textContent = `${houses} ${houses === 1 ? 'casa' : 'case'}`
  el.trees.textContent = `${game.stats.trees} ${game.stats.trees === 1 ? 'albero' : 'alberi'}`
  document.body.dataset.phase = phase === 'day' && season === 3 ? 'winter' : phase
  if (el.theme) el.theme.content = skyColor(phase, season)
  if (ui.tool !== 'place') el.hint.hidden = game.didDig
}

let last = performance.now()
let acc = 0
function frame(now) {
  const rect = canvas.getBoundingClientRect()
  if (Math.abs(rect.width - view.view.cssW) > 0.5 || Math.abs(rect.height - view.view.cssH) > 0.5) {
    view.resize(rect.width, rect.height)
  }
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  if (!document.hidden && !window.__fiorivalle.pause) {
    acc += dt
    const stepDt = 1 / 30
    while (acc >= stepDt) {
      const events = step(game, stepDt)
      for (const event of events) handleEvent(event)
      acc -= stepDt
    }
    audio.update(game, dt)
    if (now - saveAt > 4000) {
      writeSave(game, audio.enabled)
      saveAt = now
    }
  }
  updateHud()
  view.draw(game, ui, now)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

function handleEvent(event) {
  if (event.name === 'goal') {
    const goal = GOALS.find((item) => item.id === event.data.id)
    toast(`Traguardo: ${goal ? goal.title : 'fatto'}`)
    audio.chime()
    vibrate(12)
    renderGoals()
  } else if (event.name === 'house') {
    toast('Qualcuno ha trovato casa.')
    audio.chime()
    view.burst('house', event.data.x, event.data.y)
    vibrate(10)
  } else if (event.name === 'arrive') {
    view.burst('place', event.data.x, event.data.y)
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) writeSave(game, audio.enabled)
})
window.addEventListener('pagehide', () => writeSave(game, audio.enabled))

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const scopeUrl = new URL(import.meta.env.BASE_URL, window.location.href)
    const swUrl = new URL('sw.js', scopeUrl)
    navigator.serviceWorker.register(swUrl.href, { scope: scopeUrl.href }).catch(() => {})
  })
}

window.__fiorivalle = {
  get game() { return game },
  set game(next) { game = next },
  view,
  audio,
  pause: false,
  step,
  createValley,
  paintSegment,
  setTool,
  toast
}
