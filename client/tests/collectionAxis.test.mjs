import test from 'node:test'
import assert from 'node:assert/strict'
import { collectionKey, favoriteAxis, numberTicks, rankAt, tickActivity } from '../src/components/gallery/collectionAxis.ts'
import { marginArt, marginStats } from '../src/components/gallery/marginSketches.ts'

const day = 86400000
const items = [1, 2, 2, 10].map((n, i) => ({ board: i < 2 ? 'a' : 'b', postId: i % 2 + 1, timelineAt: n * day + i }))

test('favorites use UTC days and board-specific ranks, including across empty periods', () => {
  for (const ascending of [true, false]) {
    const axis = favoriteAxis(ascending ? items : items.toReversed(), ascending, true)
    assert.equal(axis.number('a', 1), ascending ? 1 : 4)
    assert.equal(axis.number('b', 1), ascending ? 3 : 2)
    assert.equal(rankAt(axis, 2 * day), 2)
    assert.equal(rankAt(axis, 3 * day), 2)
    assert.equal(rankAt(axis, 9 * day), ascending ? 4 : 1)
    assert.equal(tickActivity(axis.dates, ascending, 2 * day, 3 * day), 2)
    assert.equal(tickActivity(axis.dates, ascending, 3 * day, 10 * day), 0)
  }
})

test('incomplete dates and short ranges use item counts', () => {
  for (const rows of [[...items, {board: 'b', postId: 7}], items.slice(1, 3)]) {
    const axis = favoriteAxis(rows, false, false)
    assert.equal(axis.dates, undefined)
    assert.equal(rankAt(axis, 1.8), 2)
    assert.equal(rankAt(axis, 1000), rows.length)
  }
})

test('zoom subdivides a bounded set of ticks at the same pointer height', () => {
  assert.ok(numberTicks(1, 1000000, .0005, 1, 50, 550).length < 200)
  const ticks = numberTicks(93, 110, 30, 101, 240, 550)
  assert.equal(ticks.find(t => t.t === 101).top, '240px')
  assert.equal(ticks.find(t => t.t === 100).top, '210px')
})

test('collection bookmark signatures partition boards, pools and favorite searches', () => {
  const keys = [collectionKey('pool', 'a', 1), collectionKey('pool', 'b', 1), collectionKey('pool', 'a', 2),
    collectionKey('favorites', '{}'), collectionKey('favorites', '{"sort":"oldest"}')]
  assert.equal(new Set(keys).size, keys.length)
  for (const key of keys) assert.equal(JSON.parse(key).length, 4)
})

test('first love follows save order, including device-only results, never a filtered rank', () => {
  for (const oldest of [true, false]) {
    const rows = items.map(({board, postId}) => ({board, postId}))
    const tiles = rows.map(({board, postId}, index) => ({board, index, left: 0, top: index * 300, height: 300,
      post: {id: postId, files: {preview: 'image'}, tags: {all: []}}}))
    const draw = enabled => marginArt(tiles, marginStats(tiles, [], false), [], false, tile => tile.board,
      () => false, () => false, 600, new Map(), favoriteAxis(rows, oldest, enabled))
    assert.equal(draw(true).find(item => item.study?.text === 'first love!')?.key, oldest ? 'a:1' : 'b:2')
    assert.ok(!draw(false).some(item => item.study))
  }
})
