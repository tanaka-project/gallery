import assert from 'node:assert/strict'
import test from 'node:test'
import { divergence, shiftFrame } from '../src/modules/divergence.ts'

const empty = { posts: [], searches: [], pinned: [] }
const post = { board: 'danbooru', postId: 1 }
const search = { board: 'all', tags: 'sky', width: 800 }

test('empty, ordinary and Steins Gate readings stay stable', () => {
  assert.equal(divergence(empty), '0000000')
  assert.equal(divergence({ ...empty, posts: [post] }), '0696182')
  assert.equal(divergence({ ...empty, posts: [{ ...post, postId: 11 }] }), '1048596')
})

test('the same ordered content restores the reading regardless of dates', () => {
  const other = { ...post, board: 'safebooru' }
  const activity = { posts: [post, other], searches: [search], pinned: [search] }
  const reading = divergence(activity)
  assert.notEqual(divergence({ ...activity, posts: [other, post] }), reading)
  assert.notEqual(divergence({ ...activity, pinned: [] }), reading)
  assert.notEqual(divergence({ ...activity, searches: [{ ...search, width: 900 }] }), reading)
  assert.equal(divergence({
    posts: [{ ...post, seenAt: '2026-12-16' }, other],
    searches: [{ width: 800, tags: 'sky', board: 'all' }],
    pinned: [{ ...search, pinnedAt: '2026-12-15' }]
  }), reading)
})

test('Undo plays the same digits backwards including both endpoints', () => {
  const from = '1048596'
  const to = '0000000'
  const frames = Array.from({ length: 13 }, (_, tick) => shiftFrame({ from, to, reverse: false }, tick))
  assert.equal(frames[0], from)
  assert.equal(frames[12], to)
  for (const [tick, frame] of frames.reverse().entries()) {
    assert.equal(shiftFrame({ from: to, to: from, reverse: true }, tick), frame)
  }
})
