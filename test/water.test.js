import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CELL,
  N,
  applyBrush,
  createWorld,
  goalProgress,
  placeSpring,
  step
} from '../src/sim.js'

function wetFar(world, spring, minCells) {
  let far = 0
  for (let z = 0; z < N; z++) {
    for (let x = 0; x < N; x++) {
      if (
        Math.hypot(x - spring.ix, z - spring.iz) > minCells &&
        world.w[z * N + x] > 0.025
      )
        far++
    }
  }
  return far
}

test('la sorgente resta nel suo laghetto', () => {
  const world = createWorld(4)
  const spring = world.springs[0]
  for (let i = 0; i < 40; i++) step(world, 0.05)
  assert.ok(world.w[spring.iz * N + spring.ix] > 0.05)
  assert.equal(wetFar(world, spring, 9), 0)
})

test('l’acqua segue un canale scavato in discesa', () => {
  const world = createWorld(4)
  const spring = world.springs[0]
  for (let k = 0; k < 22; k++) {
    for (let n = 0; n < 8; n++)
      applyBrush(
        world,
        spring.ix * CELL,
        (spring.iz + 3 + k) * CELL,
        'dig',
        1.35,
        1.3,
        0.08
      )
  }
  for (let i = 0; i < 80; i++) step(world, 0.05)
  let wet = 0
  for (let k = 4; k < 20; k++)
    if (world.w[(spring.iz + k) * N + spring.ix] > 0.02) wet++
  assert.ok(wet >= 8, `bagnate ${wet}`)
  // A channel on level ground need not produce a waterfall.
})

test('un secondo braccio riceve acqua', () => {
  const world = createWorld(6)
  const spring = world.springs[0]
  for (let k = 0; k < 12; k++) {
    for (let n = 0; n < 6; n++)
      applyBrush(
        world,
        spring.ix * CELL,
        (spring.iz + 3 + k) * CELL,
        'dig',
        1.3,
        1.2,
        0.08
      )
  }
  for (let k = 0; k < 8; k++) {
    for (let n = 0; n < 6; n++) {
      applyBrush(
        world,
        (spring.ix - 1 - k) * CELL,
        (spring.iz + 8 + k) * CELL,
        'dig',
        1.25,
        1.3,
        0.08
      )
    }
  }
  for (let i = 0; i < 70; i++) step(world, 0.05)
  let branch = 0
  for (let k = 2; k < 8; k++) {
    const x = spring.ix - 1 - k
    const z = spring.iz + 8 + k
    if (world.w[z * N + x] > 0.02) branch++
  }
  assert.ok(branch >= 3, `braccio ${branch}`)
})

test('una conca trattiene l’acqua', () => {
  const world = createWorld(2)
  const spring = world.springs[0]
  const x = (spring.ix + 8) * CELL
  const z = spring.iz * CELL
  for (let n = 0; n < 12; n++) applyBrush(world, x, z, 'dig', 1.6, 1.4, 0.1)
  placeSpring(world, x, z)
  for (let i = 0; i < 30; i++) step(world, 0.05)
  const { ix, iz } = { ix: Math.round(x / CELL), iz: Math.round(z / CELL) }
  assert.ok(world.w[iz * N + ix] > 0.08)
})

test('il sole asciuga l’acqua e alza il vapore', () => {
  const world = createWorld(3)
  const spring = world.springs[0]
  const i = spring.iz * N + spring.ix
  const before = world.w[i]
  applyBrush(world, spring.ix * CELL, spring.iz * CELL, 'sun', 1.8, 1.3, 0.2)
  assert.ok(world.w[i] < before * 0.7, `acqua ${world.w[i]} da ${before}`)
  assert.ok(world.steam.length > 0)
  step(world, 0.05)
  assert.ok(world.w[i] < before * 0.85, 'la sorgente riempie subito')
})

test('la pioggia bagna subito', () => {
  const world = createWorld(3)
  const spring = world.springs[0]
  const ix = spring.ix + 12
  const iz = spring.iz
  const i = iz * N + ix
  const before = world.w[i]
  applyBrush(world, ix * CELL, iz * CELL, 'rain', 1.4, 1.2, 0.05)
  assert.ok(world.w[i] > before + 0.04)
  assert.ok(world.moisture[i] > 0.3)
})

test('acqua isolata nel laghetto non completa il collegamento alla sorgente', () => {
  const world = createWorld(5, 0)
  assert.ok(world.target)
  assert.ok(goalProgress(world) < 0.6)
  const t = world.target
  applyBrush(world, t.ix * CELL, t.iz * CELL, 'rain', 0.7, 1, 0.05)
  for (let z = t.iz - 8; z <= t.iz + 8; z++) {
    for (let x = t.ix - 8; x <= t.ix + 8; x++) {
      if (Math.hypot(x - t.ix, z - t.iz) * CELL <= t.r) world.w[z * N + x] = 0.2
    }
  }
  assert.ok(goalProgress(world) < 1)
})

test('le case guardano l’acqua e crollano se scavi sotto', () => {
  const world = createWorld(8)
  const spring = world.springs[0]
  for (let k = 0; k < 16; k++) {
    for (let n = 0; n < 5; n++)
      applyBrush(
        world,
        spring.ix * CELL,
        (spring.iz + 4 + k) * CELL,
        'dig',
        1.3,
        1.1,
        0.08
      )
  }
  for (let i = 0; i < 220; i++) step(world, 0.1)
  assert.ok(world.houses.length >= 1, 'nessuna casa')
  const house = world.houses[0]
  const snapped = Math.abs(((house.yaw * 180) / Math.PI) % 15)
  assert.ok(snapped < 0.01 || Math.abs(snapped - 15) < 0.01)
  const before = world.houses.length
  for (let n = 0; n < 14; n++)
    applyBrush(world, house.x, house.z, 'dig', 1.8, 1.6, 0.1)
  assert.ok(world.houses.length < before, 'la casa non è crollata')
  assert.ok(world.dust.length > 0)
})
