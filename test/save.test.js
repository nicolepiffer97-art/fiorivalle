import assert from 'node:assert/strict'
import test from 'node:test'
import { hydrate, serialize } from '../src/save.js'
import { CELL, applyBrush, createWorld } from '../src/sim.js'

test('il salvataggio ricostruisce il rilievo scavato', () => {
  const world = createWorld(12)
  const spring = world.springs[0]
  applyBrush(world, spring.ix * CELL, (spring.iz + 6) * CELL, 'dig', 1.4, 1.2, 0.2)
  const data = serialize(world)
  const copy = hydrate(data)
  const i = (spring.iz + 6) * world.h.length / world.h.length
  const index = (spring.iz + 6) * 64 + spring.ix
  assert.ok(Math.abs(copy.h[index] - world.h[index]) < 0.02)
  assert.equal(copy.seed, world.seed)
  assert.equal(copy.springs[0].ix, spring.ix)
  void i
})
