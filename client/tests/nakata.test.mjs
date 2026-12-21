import test from 'node:test'
import assert from 'node:assert/strict'
import { perspective, placement } from '../src/modules/nakata.ts'

const eyes = [[.24,.49],[.64,.33]]

test('both cutout centres stay on the eyes for all supported perspective strengths', () => {
  for (const width of [28, 36, 256, 331.5]) {
    for (const skew of [-.12, 0, .12]) {
      const css = placement(eyes,skew,width)
      const [tx,ty] = css.match(/translate\(([^%]+)%, ([^%]+)%/).slice(1).map(Number)
      const m = css.match(/matrix3d\(([^)]+)\)/)[1].split(',').map(Number)
      const offset = Number(css.match(/translateY\(([^%]+)%/)[1])
      eyes.forEach(([x,y],i) => {
        const u = (i ? 4.5 : -4.5)*width/24
        const v = (.25/24 + offset/100)*width
        const w = 1 + m[3]*u
        assert.ok(Math.abs(.5 + tx/100 + (m[0]*u+m[4]*v+m[12])/w/width - x) < 1e-6)
        assert.ok(Math.abs(.5 + ty/100 + (m[1]*u+m[5]*v+m[13])/w/width - y) < 1e-6)
      })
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
