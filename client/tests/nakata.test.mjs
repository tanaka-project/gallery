import test from 'node:test'
import assert from 'node:assert/strict'
import { perspective, projection, maskPaths, phantomContours } from '../src/modules/nakata.ts'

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

test('Tailored keeps a tilted wink at minimum size and expands only the open eye', () => {
  const base = phantomContours({})
  const height = points => Math.max(...points.map(p => p[1]))-Math.min(...points.map(p => p[1]))
  assert.ok(Math.abs(height(base.left)/height(phantomContours().left)-.8) < 1e-8)
  for (const k of [-.12, 0, .12]) {
    const project = projection(eyes,k)
    const points = Array(28).fill([0,0])
    const peaks = Array(28).fill(1)
    for (const i of [0,1]) {
      const lid = [-3,0,3,3,0,-3].map((x,j) =>
        project([7.5+9*i+x,12.25+(i ? (j<3 ? -3 : 3) : x*.4)]).map(n => n/24))
      points.splice(11+6*i,6,...lid)
    }
    const fitted = phantomContours({ eyes, points, peaks },k)
    assert.deepEqual(fitted.left,base.left)
    assert.notDeepEqual(fitted.right,base.right)
    fitted.right.forEach(([x,y],j) => {
      const [a,b] = base.right[j]
      assert.ok(Math.abs(x-16.5) >= Math.abs(a-16.5)-1e-8)
      assert.ok(Math.abs(y-12.25) >= Math.abs(b-12.25)-1e-8)
    })
    peaks[18] = .2
    assert.deepEqual(phantomContours({ eyes, points, peaks },k),base)
  }
})
