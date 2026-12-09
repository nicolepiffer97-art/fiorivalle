import assert from 'node:assert/strict'
import test from 'node:test'
import { hydrate, serialize } from '../src/save.js'
import { CELL, applyBrush, createWorld, placeSpring, step } from '../src/sim.js'

test('il salvataggio ricostruisce il rilievo scavato', () => {
  const world = createWorld(12)
  const spring = world.springs[0]
  applyBrush(
    world,
    spring.ix * CELL,
    (spring.iz + 6) * CELL,
    'dig',
    1.4,
    1.2,
    0.2
  )
  const data = serialize(world)
  const copy = hydrate(data)
  const i = ((spring.iz + 6) * world.h.length) / world.h.length
  const index = (spring.iz + 6) * 64 + spring.ix
  assert.ok(Math.abs(copy.h[index] - world.h[index]) < 0.02)
  assert.equal(copy.seed, world.seed)
  assert.equal(copy.springs[0].ix, spring.ix)
  void i
})

test('salvataggio e annulla conservano identità, oggetti e tempi di crescita', () => {
  const world = createWorld(12, 3)
  placeSpring(world, 23, 16)
  for (let n = 0; n < 800; n++) step(world, 0.1)
  const saved = serialize(world)
  const copy = hydrate(saved)
  assert.equal(copy.levelIndex, 3)
  assert.equal(copy.nextId, world.nextId)
  assert.equal(copy.rng.getState(), world.rng.getState())
  assert.deepEqual(copy.houses, world.houses)
  assert.deepEqual(copy.mill, world.mill)
  assert.deepEqual(copy.bridges, world.bridges)
  assert.deepEqual(copy.sheep, world.sheep)
  assert.equal(copy.settleIn, world.settleIn)
  world.plants.push({ id: 9000, kind: 'tree' })
  world.springs[0].level += 1
  assert.ok(
    !saved.plants.some((p) => p.id === 9000),
    'lo snapshot deve restare indipendente'
  )
  assert.notEqual(saved.springs[0].level, world.springs[0].level)
})

test('i salvataggi precedenti si aprono con ID liberi per le nuove piante', () => {
  const data = serialize(createWorld(4, 1))
  data.v = 3
  delete data.nextId
  delete data.rngState
  data.plants.push({
    id: 500,
    kind: 'bush',
    ix: 20,
    iz: 20,
    x: 10,
    z: 10,
    born: 0,
    variant: 0.5
  })
  const world = hydrate(data)
  assert.equal(world.nextId, 501)
})
