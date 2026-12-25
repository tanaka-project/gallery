import assert from 'node:assert/strict'
import test from 'node:test'
import { createWheelDetector } from '../src/modules/imageWheel.ts'

function input() {
  const detect = createWheelDetector()
  return (timeStamp, deltaY, overrides) => detect({ timeStamp, deltaY, deltaMode: 0, deltaX: 0, ...overrides })
}

test('mouse wheel openings across units and display scales', () => {
  for (const step of [4.000244, 16, -24, 33, 53, -100]) assert.equal(input()(0, step), true)
  for (const deltaMode of [1, 2]) assert.equal(input()(0, 1, { deltaMode }), true)
  assert.equal(input()(0, -3, { wheelDeltaY: 120 }), true)
})

test('slow repeated notches can correct an ambiguous opening', () => {
  for (const gap of [65, 310]) {
    const wheel = input()
    assert.equal(wheel(0, 8), false)
    assert.equal(wheel(gap, -8), true)
    assert.equal(wheel(gap + 10, -2), true)
  }
})

test('trackpad acceleration, incidental legacy multiples and momentum stay pan', () => {
  for (const start of [0.5, 2, 3.25, 9]) {
    const wheel = input()
    assert.equal(wheel(0, start), false)
    assert.equal(wheel(12, 40, { wheelDeltaY: -120 }), false)
    assert.equal(wheel(24, 80), false)
    assert.equal(wheel(60, 80), false)
    assert.equal(wheel(300, 53), true)
    assert.equal(wheel(310, 53, { deltaX: 12 }), false)
    assert.equal(wheel(320, 53), false)
  }
})

test('only horizontal motion renews the two-second pan window', () => {
  const wheel = input()
  assert.equal(wheel(0, 0, { deltaX: 1 }), false)
  assert.equal(wheel(1500, 50, { deltaX: -2 }), false)
  assert.equal(wheel(2600, 100), false)
  assert.equal(wheel(3499, 40, { wheelDeltaY: -120 }), false)
  assert.equal(wheel(3510, 40), false) // keep the ongoing gesture together
  assert.equal(wheel(3800, 100), true)
})
