import assert from 'node:assert/strict'
import test from 'node:test'
import { hydrate, serialize } from '../src/save.js'
import { createValley, idx, paintSegment, step } from '../src/sim.js'

test('il salvataggio ricostruisce ruscello e crescita', () => {
  const game = createValley(15)
  paintSegment(game, game.spring.x + 0.5, game.spring.y + 0.5, game.spring.x + 0.5, game.spring.y + 12.5, 'dig')
  for (let i = 0; i < 20; i++) step(game, 0.05)
  game.goals.ruscello = true
  game.didDig = true
  const data = serialize(game, true)
  const copy = hydrate(data)
  const i = idx(game.spring.x, game.spring.y + 6)
  assert.ok(Math.abs(copy.elev[i] - game.elev[i]) < 0.002)
  assert.equal(copy.seed, game.seed)
  assert.equal(copy.didDig, true)
  assert.equal(copy.goals.ruscello, true)
  assert.equal(copy.spring.x, game.spring.x)
})
