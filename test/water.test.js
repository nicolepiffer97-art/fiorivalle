import assert from 'node:assert/strict'
import test from 'node:test'
import {
  COLS,
  ROWS,
  createValley,
  digCell,
  idx,
  paintSegment,
  placeObject,
  step,
  undo
} from '../src/sim.js'

function ascii(game) {
  let out = ''
  for (let y = 0; y < ROWS; y++) {
    let row = ''
    for (let x = 0; x < COLS; x++) {
      const i = idx(x, y)
      const wet = game.water[i] > 0.03
      const carved = game.original[i] - game.elev[i] > 0.05
      if (x === game.spring.x && y === game.spring.y) row += wet ? 'S' : 's'
      else if (wet && carved) row += '~'
      else if (wet) row += 'o'
      else if (carved) row += ','
      else if (game.elev[i] > 0.9) row += '^'
      else row += '.'
    }
    out += row + '\n'
  }
  return out
}

function wetNear(game, x, y, r = 1.6) {
  let best = 0
  for (let yy = Math.floor(y - r); yy <= Math.ceil(y + r); yy++) {
    for (let xx = Math.floor(x - r); xx <= Math.ceil(x + r); xx++) {
      if (xx < 0 || yy < 0 || xx >= COLS || yy >= ROWS) continue
      best = Math.max(best, game.water[idx(xx, yy)])
    }
  }
  return best
}

test('la sorgente resta nel suo bacino', () => {
  const game = createValley(7)
  for (let i = 0; i < 40; i++) step(game, 0.05)
  assert.ok(game.water[game.spring.i] > 0.08, 'la sorgente è asciutta')
  let far = 0
  for (let i = 0; i < game.water.length; i++) {
    const x = i % COLS
    const y = Math.floor(i / COLS)
    if (Math.hypot(x - game.spring.x, y - game.spring.y) > 4.4 && game.water[i] > 0.02) far++
  }
  assert.equal(far, 0, `l'acqua è uscita dal bacino\n${ascii(game)}`)
})

test('il ruscello segue il canale e non allaga le rive', () => {
  const game = createValley(11)
  const sx = game.spring.x + 0.5
  const sy = game.spring.y + 0.5
  paintSegment(game, sx, sy, sx, ROWS - 1.2, 'dig')
  for (let i = 0; i < 80; i++) step(game, 0.05)
  const end = wetNear(game, game.spring.x, ROWS - 3, 2.2)
  assert.ok(end > 0.03, `l'acqua non arriva in fondo\n${ascii(game)}`)

  let leaks = 0
  for (let y = game.spring.y + 3; y < ROWS - 2; y++) {
    for (const x of [game.spring.x - 3, game.spring.x + 3]) {
      const i = idx(x, y)
      const carved = game.original[i] - game.elev[i] > 0.05
      if (!carved && game.water[i] > 0.03) leaks++
    }
  }
  assert.ok(leaks < 2, `troppe perdite sulle rive (${leaks})\n${ascii(game)}`)
  assert.ok(game.stats.channel >= 6, `canale bagnato troppo corto (${game.stats.channel})`)
})

test('l’acqua si divide in due bracci a valle', () => {
  const game = createValley(21)
  const sx = game.spring.x
  const sy = game.spring.y
  paintSegment(game, sx + 0.5, sy + 0.5, sx + 0.5, sy + 6.5, 'dig')
  paintSegment(game, sx + 0.5, sy + 6.5, sx - 2.5, sy + 20.5, 'dig')
  paintSegment(game, sx + 0.5, sy + 6.5, sx + 2.5, sy + 20.5, 'dig')
  for (let i = 0; i < 90; i++) step(game, 0.05)
  const left = wetNear(game, sx - 2, sy + 19, 1.6)
  const right = wetNear(game, sx + 2, sy + 19, 1.6)
  assert.ok(left > 0.025 && right > 0.025, `sinistra ${left.toFixed(3)} destra ${right.toFixed(3)}\n${ascii(game)}`)
})

test('una conca scavata trattiene un laghetto', () => {
  const game = createValley(4)
  const sx = game.spring.x
  const sy = game.spring.y
  const py = Math.min(ROWS - 4, sy + 14)
  paintSegment(game, sx + 0.5, sy + 0.5, sx + 0.5, py + 0.5, 'dig')
  for (let y = py - 1; y <= py + 1; y++) {
    for (let x = sx - 1; x <= sx + 1; x++) {
      digCell(game, x, y, 1)
      digCell(game, x, y, 1)
      digCell(game, x, y, 1)
    }
  }
  for (let i = 0; i < 60; i++) step(game, 0.05)
  let pond = 0
  let pondN = 0
  for (let y = py - 1; y <= py + 1; y++) {
    for (let x = sx - 1; x <= sx + 1; x++) {
      pond += game.water[idx(x, y)]
      pondN++
    }
  }
  assert.ok(pond / pondN > 0.05, `laghetto poco profondo (${(pond / pondN).toFixed(3)})\n${ascii(game)}`)
})

test('annulla ripristina la terra e il ponte si posa solo sull’acqua', () => {
  const game = createValley(3)
  const before = game.elev[idx(game.spring.x, game.spring.y + 6)]
  paintSegment(game, game.spring.x + 0.5, game.spring.y + 0.5, game.spring.x + 0.5, game.spring.y + 12.5, 'dig')
  assert.notEqual(game.elev[idx(game.spring.x, game.spring.y + 6)], before)
  assert.equal(undo(game), true)
  assert.equal(game.elev[idx(game.spring.x, game.spring.y + 6)], before)

  const dry = placeObject(game, 'bridge', 4, 10)
  assert.equal(dry.ok, false)
  paintSegment(game, game.spring.x + 0.5, game.spring.y + 0.5, game.spring.x + 0.5, ROWS - 1.2, 'dig')
  for (let i = 0; i < 50; i++) step(game, 0.05)
  const placed = placeObject(game, 'bridge', game.spring.x, game.spring.y + 10)
  assert.equal(placed.ok, true, placed.reason || 'ponte rifiutato')
  assert.ok(placed.obj.spans.length >= 1)
})

test('la stessa semenza ricostruisce la stessa valle', () => {
  const a = createValley(99)
  const b = createValley(99)
  assert.deepEqual(Array.from(a.elev), Array.from(b.elev))
  assert.deepEqual([a.spring.x, a.spring.y], [b.spring.x, b.spring.y])
})

test('un passo di simulazione resta leggero', () => {
  const game = createValley(5)
  paintSegment(game, game.spring.x + 0.5, game.spring.y + 0.5, game.spring.x + 0.5, ROWS - 1.2, 'dig')
  const t0 = Date.now()
  for (let i = 0; i < 60; i++) step(game, 1 / 30)
  const ms = Date.now() - t0
  assert.ok(ms < 800, `troppo lento: ${ms}ms`)
})
