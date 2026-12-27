import test from 'node:test'
import assert from 'node:assert/strict'
import { archiveRanges } from '../src/components/gallery/archiveRange.ts'
import { scrollTime } from '../src/components/gallery/scrollTime.ts'
import { anchorOffset } from '../src/modules/galleryAnchor.ts'

test('manual marks moved offscreen by a device or zoom change center on the ink', () => {
  const saved = { within: .75, offset: 690 }
  const mobile = anchorOffset(saved, 360, 0, 700)
  assert.equal(mobile + 360 * saved.within, (700 - 96) / 2)
  const desktop = anchorOffset({ within: .25, offset: -200 }, 300, 84, 900)
  assert.equal(desktop + 300 * .25, (84 + 900 - 24) / 2)
  assert.equal(anchorOffset(saved, 120, 84, 1100), 690)
  assert.equal(anchorOffset({ offset: -200 }, 360, 84, 700), -200)
})

test('scrolling across a large time gap is continuous and reversible', () => {
  const tiles = [{ top: 500, index: 1 }, { top: 0, index: 0 }]
  const at = line => scrollTime(tiles, line, 400, tile => tile.index * 280)
  assert.deepEqual([359, 360, 499, 500, 501, 640, 641].map(at), [0, 0, 139, 140, 141, 280, 280])
  assert.equal(at(500), 140)
  assert.equal(scrollTime(tiles, 500, 400, () => NaN), undefined)
})

test('archive ranges reuse only known edges within a scope and reject bad endpoints', async () => {
  const range = archiveRanges()
  const calls = []
  const lookup = async edge => { calls.push(edge); return edge === 'oldest' ? 100 : 200 }
  assert.deepEqual(await range('alice', { newest: 150 }, lookup), { start: 100, end: 150 })
  assert.deepEqual(await range('alice', { newest: 170 }, lookup), { start: 100, end: 170 })
  assert.deepEqual(await range('bob', {}, lookup), { start: 100, end: 200 })
  assert.deepEqual(calls, ['oldest', 'oldest', 'newest'])
  assert.equal(await range('missing', {}, async () => NaN), undefined)
  assert.equal(await range('reversed', { newest: 20, oldest: 50 }, lookup), undefined)
})
