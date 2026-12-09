import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CELL,
  LEVELS,
  N,
  applyBrush,
  createWorld,
  goalProgress,
  step
} from '../src/sim.js'
import { paintSegment } from '../src/input.js'

const advance = (world, seconds) => {
  for (let n = 0; n < Math.round(seconds * 10); n++) step(world, 0.1)
}
function irrigate(world) {
  const spring = world.springs[0],
    from = { x: spring.ix * CELL, z: spring.iz * CELL }
  const targets = world.target
    ? [{ x: world.target.ix * CELL, z: world.target.iz * CELL }]
    : [
        { x: from.x, z: 31.5 },
        { x: 31.5, z: from.z },
        { x: 1, z: from.z },
        { x: from.x, z: 2 }
      ]
  for (const to of targets)
    paintSegment(world, from, to, 'dig', 1.3, 1.15, 1 / 30)
}
for (let level = 0; level < LEVELS.length; level++) {
  test(`isola ${level + 1}: non si completa da sola`, () => {
    const world = createWorld(4, level),
      count = world.plants.length
    advance(world, 50)
    assert.equal(goalProgress(world), 0)
    assert.equal(world.plants.length, count)
    assert.equal(world.houses.length, 0)
  })
  test(`isola ${level + 1}: obiettivo raggiungibile con gli strumenti`, () => {
    for (const seed of [1, 4, 19]) {
      const world = createWorld(seed, level)
      irrigate(world)
      for (let n = 0; n < 1800 && goalProgress(world) < 1; n++) step(world, 0.1)
      assert.equal(goalProgress(world), 1, `isola ${level + 1}, seme ${seed}`)
      if (world.target) {
        const t = world.target
        assert.ok(
          world.w[t.iz * N + t.ix] > 0.04,
          'il centro della conca deve contenere acqua'
        )
      }
    }
  })
}
test('premere e tenere scava davvero; i tratti veloci restano continui', () => {
  const held = createWorld(4, 1),
    from = { x: 19, z: 16 },
    i = 32 * N + 38,
    before = held.h[i]
  for (let n = 0; n < 30; n++)
    paintSegment(held, from, from, 'dig', 1.6, 1.15, 1 / 30)
  assert.ok(before - held.h[i] > 0.7)
  const world = createWorld(4, 1)
  paintSegment(
    world,
    { x: 16, z: 16 },
    { x: 28, z: 16 },
    'dig',
    1.3,
    1.15,
    1 / 30
  )
  for (let x = 34; x <= 54; x++)
    assert.ok(
      world.h[32 * N + x] < world.h0[32 * N + x] - 0.35,
      `buco nello scavo a ${x}`
    )
})
test('stessa simulazione a 30 e 60 fotogrammi al secondo', () => {
  const a = createWorld(4, 1),
    b = createWorld(4, 1)
  irrigate(a)
  irrigate(b)
  for (let n = 0; n < 600; n++) step(a, 1 / 60)
  for (let n = 0; n < 300; n++) step(b, 1 / 30)
  assert.deepEqual(a.w, b.w)
  assert.deepEqual(a.plants, b.plants)
  assert.equal(a.simTime, b.simTime)
})
test('un passo nullo non muove acqua, tempo o crescita', () => {
  const world = createWorld(4),
    water = world.w.slice()
  step(world, 0)
  assert.deepEqual(world.w, water)
  assert.equal(world.simTime, 0)
})
test('un obiettivo raggiunto resta sbloccato anche se la valle cambia', () => {
  const world = createWorld(4, 0)
  irrigate(world)
  for (let n = 0; n < 1000 && !world.completed; n++) step(world, 0.1)
  assert.ok(world.completed)
  world.w.fill(0)
  assert.equal(goalProgress(world), 1)
})
test('case e vegetazione non invadono sorgenti o lo stesso spazio', () => {
  const world = createWorld(4, 2)
  irrigate(world)
  advance(world, 120)
  assert.ok(world.houses.length >= 5)
  for (const house of world.houses) {
    for (const s of world.springs)
      assert.ok(Math.hypot(house.x - s.ix * CELL, house.z - s.iz * CELL) >= 4)
    for (const p of world.plants)
      assert.ok(Math.hypot(house.x - p.x, house.z - p.z) > 1.3)
  }
  const house = world.houses[0]
  applyBrush(world, house.x, house.z, 'rain', 2, 2, 0.8)
  advance(world, 0.2)
  assert.ok(
    !world.houses.includes(house),
    'una casa allagata deve lasciare posto all’acqua'
  )
})
