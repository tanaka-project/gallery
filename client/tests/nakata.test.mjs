import test from 'node:test'
import assert from 'node:assert/strict'
import { perspective, projection, maskPaths } from '../src/modules/nakata.ts'

const eyes = [[.24,.49],[.64,.33]]

test('both cutout centres stay on the eyes for all supported perspective strengths', () => {
  for (const skew of [-.12, 0, .12]) {
    const project = projection(eyes, skew)
    for (const i of [0,1]) {
      const [x,y] = project([i ? 16.5 : 7.5, 12.25])
      assert.ok(Math.hypot(x/24-eyes[i][0], y/24-eyes[i][1]) < 1e-6)
    }
  }
})

test('perspective changes the outline but preserves rim weight at each size', () => {
  for (const width of [28, 36, 44, 256, 331.5]) {
    const flat = maskPaths(eyes, 0, width)
    for (const skew of [-.12, .12]) {
      const depth = maskPaths(eyes, skew, width)
      assert.notEqual(depth.outline, flat.outline)
      assert.equal(depth.stroke, flat.stroke)
      assert.ok(depth.stroke * width / 24 >= 1)
    }
  }
})

test('larger side follows eyelid spans, with flat fallback for a weak point', () => {
  const arc = w => Array.from({length:6}, (_, i) => [i*w/5,.4])
  const result = {eyes, points:[...Array(11),...arc(.25),...arc(.14)],peaks:Array(28).fill(.8)}
  assert.ok(perspective(result) > 0)
  result.points = [...Array(11),...arc(.14),...arc(.25)]
  assert.ok(perspective(result) < 0)
  result.peaks[12] = .2
  assert.equal(perspective(result),0)
})
