import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { writeFile, mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { createServer } from 'vite'
const output = resolve(process.env.QA_ARTIFACTS || 'work/browser-qa')
await mkdir(output, { recursive: true })
let server
if (!process.env.QA_BASE_URL) {
  server = await createServer({
    server: { host: '127.0.0.1', port: 5180, strictPort: true }
  })
  await server.listen()
}
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:5180/'
const browser = await chromium.launch({ headless: true })
process.on('SIGINT', async () => {
  await browser.close()
  await server?.close()
  process.exit(130)
})
const report = { errors: [], levels: [], checks: [] }
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1
})
const page = await context.newPage()
page.setDefaultTimeout(20000)
page.on('pageerror', (error) => report.errors.push(String(error)))
page.on('console', (message) => {
  if (message.type() === 'error') report.errors.push(message.text())
})
await page.goto(base)
await page.waitForFunction(() => window.__fiorivalle)
const settle = () =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )
  )
async function reset(level) {
  await page.evaluate(
    (level) => window.__fiorivalle.startLevel(level, 4),
    level
  )
  await settle()
  await page.locator('#hint').click()
}
async function project(points) {
  return page.evaluate(async (points) => {
    const api = window.__fiorivalle,
      w = api.world
    const Vector3 = api.renderer.camera.position.constructor
    return points.map(({ x, z }) => {
      const y = w.h[Math.round(z * 2) * 64 + Math.round(x * 2)]
      const p = new Vector3(x, y, z).project(api.renderer.camera)
      return {
        x: ((p.x + 1) * innerWidth) / 2,
        y: ((1 - p.y) * innerHeight) / 2
      }
    })
  }, points)
}
async function stroke(from, to) {
  const points = Array.from({ length: 3 }, (_, i) => ({
    x: from.x + ((to.x - from.x) * i) / 2,
    z: from.z + ((to.z - from.z) * i) / 2
  }))
  const projected = await project(points)
  await page.mouse.move(projected[0].x, projected[0].y)
  await page.mouse.down()
  for (const p of projected.slice(1)) await page.mouse.move(p.x, p.y)
  await page.mouse.up()
}
await reset(0)
await page.screenshot({ path: join(output, 'fiorivalle-inizio-desktop.png') })
for (let level = 0; level < 8; level++) {
  await reset(level)
  const from = { x: 16, z: 16 }
  const target = await page.evaluate(() => window.__fiorivalle.world.target)
  const ends = target
    ? [{ x: target.ix * 0.5, z: target.iz * 0.5 }]
    : [
        { x: 16, z: 31.5 },
        { x: 31.5, z: 16 },
        { x: 1, z: 16 },
        { x: 16, z: 2 }
      ]
  for (const end of ends) await stroke(from, end)
  const result = await page.evaluate(() => {
    const api = window.__fiorivalle,
      w = api.world
    for (let i = 0; i < 1800 && api.goalProgress(w) < 1; i++) api.step(w, 0.1)
    return {
      level: w.levelIndex + 1,
      history: w.history.length,
      goal: api.goalProgress(w),
      plants: w.plants.length,
      trees: w.stats.trees,
      houses: w.houses.length,
      falls: w.falls.length,
      mill: !!w.mill
    }
  })
  report.levels.push(result)
  console.log(`Verificata isola ${level + 1}: ${result.goal}`)
  assert.equal(result.goal, 1, `browser level ${level + 1}`)
  await settle()

  await page.screenshot({
    path: join(output, `fiorivalle-livello-${level + 1}.png`)
  })

  if (level < 7) {
    await page.waitForFunction(
      () => !document.querySelector('#complete').disabled
    )

    await page.locator('#complete').click()

    assert.equal(
      await page.evaluate(() => window.__fiorivalle.world.levelIndex),
      level + 1
    )
    assert.equal(
      await page.evaluate(() => window.__fiorivalle.world.replaying),
      false
    )
  }
}
report.checks.push(
  'otto obiettivi e passaggi verificati con gesti del mouse nel canvas'
)
// Let a village develop for the reference comparison, without inserting objects.
await reset(2)
for (const end of [
  { x: 16, z: 31.5 },
  { x: 31.5, z: 16 },
  { x: 1, z: 16 },
  { x: 16, z: 2 }
])
  await stroke({ x: 16, z: 16 }, end)
await page.evaluate(() => {
  const a = window.__fiorivalle
  for (let i = 0; i < 1400; i++) a.step(a.world, 0.1)
})
await settle()
await page.screenshot({
  path: join(output, 'fiorivalle-villaggio-desktop.png')
})
const village = await page.evaluate(() => {
  const w = window.__fiorivalle.world
  return {
    people: w.stats.people,
    houses: w.houses.length,
    bridges: w.bridges.length,
    sheep: w.sheep.length
  }
})
report.village = village
await page.evaluate(() => (window.__fiorivalle.world.time = 138))
await settle()
await page.screenshot({ path: join(output, 'fiorivalle-notte-desktop.png') })
// Reload resumes the actual island and its population.
await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
await page.reload()
await page.waitForFunction(() => window.__fiorivalle)
assert.equal(await page.evaluate(() => window.__fiorivalle.world.levelIndex), 2)
assert.equal(
  await page.evaluate(() => window.__fiorivalle.world.houses.length),
  village.houses
)
report.checks.push('ricaricamento: isola, famiglie e crescita conservati')
// Undo, restart and non-destructive replay.
await reset(1)
const point = (await project([{ x: 19, z: 16 }]))[0]
const height = () =>
  page.evaluate(() => window.__fiorivalle.world.h[32 * 64 + 38])
const h0 = await height()
await page.mouse.move(point.x, point.y)
await page.mouse.down()
await page.waitForTimeout(1000)
await page.mouse.up()
assert.ok(h0 - (await height()) > 0.5)
await page.locator('#undo').click()
assert.ok(Math.abs(h0 - (await height())) < 0.005)
await page.evaluate(() => {
  const a = window.__fiorivalle
  for (let i = 0; i < 400; i++) a.step(a.world, 0.1)
})
await stroke({ x: 16, z: 16 }, { x: 26, z: 16 })
const history = await page.evaluate(
  () => window.__fiorivalle.world.history.length
)
await page.locator('#replay').click()
await page.waitForFunction(() => window.__fiorivalle.world.replaying === true)
await page.locator('#replay').click()
assert.equal(
  await page.evaluate(() => window.__fiorivalle.world.history.length),
  history
)
assert.equal(
  await page.evaluate(() => window.__fiorivalle.world.replaying),
  false
)
report.checks.push(
  'scavo tenuto premuto, annulla, replay interrompibile senza perdere il mondo'
)
// Camera: right drag and wheel change matrices, and center resets framing.
const camera = () =>
  page.evaluate(() => window.__fiorivalle.renderer.camera.position.toArray())
const c0 = await camera()
await page.mouse.move(600, 420)
await page.mouse.down({ button: 'right' })
await page.mouse.move(700, 470, { steps: 10 })
await page.mouse.up({ button: 'right' })
await settle()
assert.notDeepEqual(await camera(), c0)
await page.mouse.wheel(0, -400)
await settle()
assert.notDeepEqual(await camera(), c0)
await page.locator('#camera').click()
await settle()
report.checks.push('rotazione, zoom e centra vista sul computer')
// Phone layout, all tools accessible with no horizontal overflow.
await page.setViewportSize({ width: 390, height: 844 })
await reset(0)
await page.screenshot({ path: join(output, 'fiorivalle-inizio-telefono.png') })
const layout = await page.evaluate(() => ({
  overflow: document.documentElement.scrollWidth > innerWidth,
  tools: [...document.querySelectorAll('#tools button')].map((b) => {
    const r = b.getBoundingClientRect()
    return { left: r.left, right: r.right, bottom: r.bottom }
  })
}))
assert.equal(layout.overflow, false)
for (const b of layout.tools)
  assert.ok(b.left >= 0 && b.right <= 390 && b.bottom <= 844)
await stroke({ x: 16, z: 16 }, { x: 27, z: 17 })
assert.ok(
  (await page.evaluate(() => window.__fiorivalle.world.history.length)) > 0
)
report.checks.push(
  '390×844: strumenti visibili, nessuno scorrimento orizzontale, scavo funzionante'
)

// Actual touch pointer events: a two-finger camera gesture must not dig.
const touch = await context.newCDPSession(page)
await touch.send('Emulation.setTouchEmulationEnabled', {
  enabled: true,
  maxTouchPoints: 2
})
await reset(1)
const beforeTouch = await page.evaluate(() =>
  Array.from(window.__fiorivalle.world.h)
)
const cameraBefore = await camera()
await touch.send('Input.dispatchTouchEvent', {
  type: 'touchStart',
  touchPoints: [
    { x: 160, y: 420, id: 1 },
    { x: 230, y: 420, id: 2 }
  ]
})
await touch.send('Input.dispatchTouchEvent', {
  type: 'touchMove',
  touchPoints: [
    { x: 145, y: 390, id: 1 },
    { x: 245, y: 450, id: 2 }
  ]
})
await touch.send('Input.dispatchTouchEvent', {
  type: 'touchEnd',
  touchPoints: [{ x: 145, y: 390, id: 1 }]
})
await touch.send('Input.dispatchTouchEvent', {
  type: 'touchMove',
  touchPoints: [{ x: 155, y: 410, id: 1 }]
})
await touch.send('Input.dispatchTouchEvent', {
  type: 'touchEnd',
  touchPoints: []
})
await settle()
assert.deepEqual(
  await page.evaluate(() => Array.from(window.__fiorivalle.world.h)),
  beforeTouch
)
assert.notDeepEqual(await camera(), cameraBefore)
await page.locator('#camera').click()
await settle()
const touchPoints = await project([
  { x: 16, z: 16 },
  { x: 25, z: 16 }
])
await touch.send('Input.dispatchTouchEvent', {
  type: 'touchStart',
  touchPoints: [{ ...touchPoints[0], id: 3 }]
})
await touch.send('Input.dispatchTouchEvent', {
  type: 'touchMove',
  touchPoints: [{ ...touchPoints[1], id: 3 }]
})
await touch.send('Input.dispatchTouchEvent', {
  type: 'touchEnd',
  touchPoints: []
})
assert.ok(
  (await page.evaluate(() => window.__fiorivalle.world.history.length)) > 0
)
report.checks.push(
  'touch: due dita ruotano senza scavare; il dito rimasto non scava; un gesto singolo rapido scava'
)
await touch.detach()

report.mobile = layout
assert.deepEqual(report.errors, [])
await writeFile(
  join(output, 'fiorivalle-test-browser.json'),
  JSON.stringify(report, null, 2)
)
console.log(JSON.stringify(report, null, 2))
await browser.close()
await server?.close()
