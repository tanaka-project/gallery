import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveScrollPosition } from '../src/modules/scrollBehavior.ts'

const route = (name, { hash = '', query = {} } = {}) => ({ name, hash, query })
const env = (overrides = {}) => ({
  scrollY: 800,
  findAnchor: () => null,
  ...overrides
})

test('scrolls to top on forward navigation to standard pages without an anchor', () => {
  for (const name of ['about', 'help', 'changelog', 'albums', 'profile/preference', 'favorites', 'album']) {
    assert.deepEqual(
      resolveScrollPosition(route(name), route('posts'), null, env()),
      { top: 0 },
      `expected { top: 0 } for ${name}`
    )
  }
})

test('restores savedPosition on browser Back/Forward for any route', () => {
  const saved = { left: 0, top: 640 }
  assert.deepEqual(resolveScrollPosition(route('about'), route('help'), saved, env()), saved)
  assert.deepEqual(resolveScrollPosition(route('posts'), route('post'), saved, env()), saved)
  assert.deepEqual(resolveScrollPosition(route('recents'), route('post'), saved, env()), saved)
})

test('keeps grid scroll on same-search posts pagination and on recents', () => {
  assert.equal(
    resolveScrollPosition(
      route('posts', { query: { board: 'safebooru', tags: 'cat', page: '2' } }),
      route('posts', { query: { board: 'safebooru', tags: 'cat', page: '1' } }),
      null,
      env()
    ),
    false
  )
  assert.deepEqual(
    resolveScrollPosition(
      route('posts', { query: { board: 'safebooru', tags: 'dog' } }),
      route('posts', { query: { board: 'safebooru', tags: 'cat' } }),
      null,
      env()
    ),
    { top: 0 }
  )
  assert.equal(resolveScrollPosition(route('recents'), route('posts'), null, env()), false)
})

test('keeps post-to-post navigation in place when already at top, scrolls up when scrolled down', () => {
  assert.equal(resolveScrollPosition(route('post'), route('post'), null, env({ scrollY: 0 })), false)
  assert.deepEqual(resolveScrollPosition(route('post'), route('post'), null, env({ scrollY: 320 })), { top: 0 })
})

test('scrolls to matching in-page anchors and preserves deep preference setting links', () => {
  const anchor = { id: 'release-notes' }
  assert.deepEqual(
    resolveScrollPosition(
      route('changelog', { hash: '#release-notes' }),
      route('about'),
      null,
      env({ findAnchor: (id) => (id === 'release-notes' ? anchor : null) })
    ),
    { el: anchor }
  )
  assert.equal(
    resolveScrollPosition(
      route('profile/preference', { hash: '#privacy/activity/record-views' }),
      route('posts'),
      null,
      env()
    ),
    false
  )
})

test('scrolls to top when arriving at Help or Preferences section from another page, defers when switching inside', () => {
  assert.deepEqual(
    resolveScrollPosition(route('profile/preference', { hash: '#boards' }), route('posts'), null, env()),
    { top: 0 }
  )
  assert.deepEqual(
    resolveScrollPosition(route('help', { hash: '#controls' }), route('about'), null, env()),
    { top: 0 }
  )
  assert.equal(
    resolveScrollPosition(
      route('help', { hash: '#controls' }),
      route('help', { hash: '#start' }),
      null,
      env()
    ),
    false
  )
  assert.equal(
    resolveScrollPosition(
      route('profile/preference', { hash: '#boards' }),
      route('profile/preference', { hash: '#account' }),
      null,
      env()
    ),
    false
  )
})
