import test from 'node:test'
import assert from 'node:assert/strict'
import { tileLift, tileLiftShift, tileLiftDuration } from '../src/modules/tileLift.ts'

const bounds = { left: 260, top: 92, right: 1200, bottom: 800 }

test('keeps centered horizontal position and default rise when tile fits inside usable bounds', () => {
  const shift = tileLiftShift({ left: 600, top: 350, width: 120, height: 160 }, bounds, 1.5, -4)
  assert.deepEqual(shift, { x: 0, y: -4 })
})

test('clamps left and right edges to the grid bounds without overflowing', () => {
  // Left edge: 120px scaled 1.5x -> 180px (30px overhang on left)
  const left = tileLiftShift({ left: 260, top: 350, width: 120, height: 160 }, bounds, 1.5, -4)
  assert.deepEqual(left, { x: 30, y: -4 })

  // Right edge: 120px scaled 1.5x -> 180px (30px overhang on right)
  const right = tileLiftShift({ left: 1080, top: 350, width: 120, height: 160 }, bounds, 1.5, -4)
  assert.deepEqual(right, { x: -30, y: -4 })
})

test('clamps top edge below the blurred header and bottom edge above the viewport bottom', () => {
  // Top tile at y=92: 160px scaled 1.5x -> 240px (40px overhang above + 4px rise -> must shift down by +40)
  const top = tileLiftShift({ left: 600, top: 92, width: 120, height: 160 }, bounds, 1.5, -4)
  assert.deepEqual(top, { x: 0, y: 40 })

  // Partially scrolled under header (y=60): still shifts down so top lands at bounds.top (92)
  const underHeader = tileLiftShift({ left: 600, top: 60, width: 120, height: 160 }, bounds, 1.5, -4)
  assert.deepEqual(underHeader, { x: 0, y: 72 })

  // Bottom tile at y=640 (bottom=800): 160px scaled 1.5x -> 240px -> must shift up so bottom lands at 800
  const bottom = tileLiftShift({ left: 600, top: 640, width: 120, height: 160 }, bounds, 1.5, -4)
  assert.deepEqual(bottom, { x: 0, y: -40 })
})

test('clamps both axes simultaneously for corner tiles', () => {
  const topLeft = tileLiftShift({ left: 260, top: 92, width: 120, height: 160 }, bounds, 1.5, -4)
  assert.deepEqual(topLeft, { x: 30, y: 40 })

  const bottomRight = tileLiftShift({ left: 1080, top: 640, width: 120, height: 160 }, bounds, 1.5, -4)
  assert.deepEqual(bottomRight, { x: -30, y: -40 })
})

test('centers vertically when a tall scaled tile exceeds the usable height', () => {
  const tallBounds = { left: 0, top: 100, right: 1000, bottom: 300 }
  // 200px tall scaled 1.5x = 300px > 200px usable height -> centered at top = 50 (center = 200)
  const shift = tileLiftShift({ left: 400, top: 100, width: 100, height: 200 }, tallBounds, 1.5, -4)
  assert.deepEqual(shift, { x: 0, y: 0 })
})

test('scales lift duration smoothly with travel distance between base and cap', () => {
  assert.equal(tileLiftDuration(0, -4), 280)
  assert.ok(tileLiftDuration(0, 80) > 380 && tileLiftDuration(0, 80) < 460)
  assert.equal(tileLiftDuration(0, 400), 520)
})

test('suppresses tiny micro-zoom below ~10% on large tiles and starts lifting once meaningful', () => {
  assert.equal(tileLift(300, 1200), 0) // 4 columns -> 0
  assert.equal(tileLift(240, 1200), 0) // 5 columns -> 0
  assert.equal(tileLift(200, 1200), 0) // 6 columns (~7.8% zoom) -> 0
  assert.ok(tileLift(170, 1200) >= 0.133) // 7 columns (~15% zoom) -> lifts
  assert.equal(tileLift(80, 1200), 1) // very dense -> full lift
})

test('still shifts unzoomed tiles cleanly away from top and bottom edges when partially clipped', () => {
  // Fully visible large tile with no zoom: stays completely still
  assert.deepEqual(tileLiftShift({ left: 400, top: 200, width: 240, height: 300 }, bounds, 1, 0), { x: 0, y: 0 })
  // Partially behind header with no zoom: glides down below header
  assert.deepEqual(tileLiftShift({ left: 400, top: 40, width: 240, height: 300 }, bounds, 1, 0), { x: 0, y: 52 })
  // Partially past bottom edge with no zoom: glides up above bottom
  assert.deepEqual(tileLiftShift({ left: 400, top: 600, width: 240, height: 300 }, bounds, 1, 0), { x: 0, y: -100 })
})
