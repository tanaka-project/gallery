import assert from 'node:assert/strict'
import test from 'node:test'
import { marginArt, marginStats } from '../src/components/gallery/marginSketches.ts'
import { studies } from '../src/components/gallery/sketchbookSamples.ts'

function draw(rows, { terms = [], hide = false, favorite = false, occupied = [], id = 1 } = {}) {
  const tiles = Array.from({ length: 40 }, (_, index) => ({
    index, left: 0, top: 200 * index, height: 200,
    post: { files: { preview: 'tile.jpg' }, id: id + index, tags: { all: rows[index] ?? [] } }
  }))
  return marginArt(tiles, marginStats(tiles, terms), occupied,
    false, () => 'danbooru', () => favorite, () => hide, 600).filter(item => item.top < rows.length * 200)
}

test('a rare pair can include a common search term, but not two searched terms', () => {
  const rows = [['cat_ears', 'sleeping'], ...Array(10).fill(['cat_ears']), ...Array(10).fill(['sleeping'])]
  assert.equal(draw(rows, { terms: ['cat_ears'] })[0].tag, 'cat_ears + sleeping')
  assert.ok(draw(rows, { terms: ['cat_ears', '~sleeping'] }).every(item => !item.tag))
  assert.ok(draw(rows, { hide: true }).every(item => !item.tag))
  assert.equal(draw(rows, { favorite: true })[0].priority, 0)
})

test('rarity breaks ties and a repeated tag leaves room for a different reaction', () => {
  const rows = [['fire', 'ghost'], ['fire'], ['fire', 'book'], ['book'], ['book']]
  assert.equal(draw(rows)[0].tag, 'ghost')
  const near = draw([['fire'], ['fire']])
  assert.equal(near.filter(item => item.tag).length, 1)
  const far = draw([['fire'], [], [], [], [], [], [], ['fire']])
  assert.equal(far.filter(item => item.tag).length, 2)
  const fallback = draw([['fire'], [], [], ['fire', 'book'], ['book'], ['book']])
  assert.equal(fallback.filter(item => item.tag === 'fire').length, 1)
  assert.ok(fallback.some(item => item.tag === 'book'))
  assert.ok(draw(Array(4).fill(['fire'])).every(item => !item.tag))
  assert.equal(draw([['eating']], { occupied: [100] }).length, 0)
})

test('all sketchbook reactions are reachable and stable for a board and post', () => {
  for (const item of studies.flatMap(group => group.items)) {
    const rows = [item.tag.split(' + ')]
    let found = false
    for (let id = 1; id <= 256; id++) {
      if (draw(rows, { id })[0]?.study !== item) continue
      assert.equal(draw(rows, { id })[0].study, item)
      found = true
      break
    }
    assert.ok(found, item.tag + ' ' + item.text)
  }
})

test('paging preserves the position of a drawing even when its tag becomes common', () => {
  const tile = (id, top, tags) => ({ left: 0, top, height: 200, post: { files: { preview: 'tile.jpg' }, id, tags: { all: tags } } })
  const first = Array.from({ length: 20 }, (_, i) => tile(i, i * 200, i ? [] : ['wings']))
  function layout(rows, previous, hide = false, liked = false) {
    const tiles = rows.map((row, index) => ({ ...row, index }))
    const placed = marginArt(tiles, marginStats(tiles, []), [], false,
      () => 'board', (_, id) => liked && !id, () => hide, 600, previous)
    return new Map(placed.map(item => [item.key, item]))
  }
  const initial = layout(first)
  const saved = initial.get('board:0')
  assert.equal(saved.tag, 'wings')
  assert.equal(saved.offset, 0)
  const more = [...first, ...Array.from({ length: 10 }, (_, i) => tile(i + 20, 4000 + i * 200, ['wings']))]
  assert.notEqual(layout(more).get(saved.key)?.tag, 'wings')
  const appended = layout(more, initial)
  assert.deepEqual(appended.get(saved.key), saved)
  const shifted = [tile(99, 0, []), ...more.map(row => ({ ...row, top: row.top + 200 }))]
  assert.deepEqual(layout(shifted, appended).get(saved.key), { ...saved, top: saved.top + 200 })
  assert.ok(!layout(first, initial, true).get(saved.key)?.tag)
  assert.equal(layout(first, initial, false, true).get(saved.key).priority, 0)
  assert.equal(layout([], initial).size, 0)
})

test('highlights keep favorites and high scores but remove retained tag sketches', () => {
  const tiles = Array.from({ length: 40 }, (_, index) => ({
    index, left: 0, top: index * 200, height: 200,
    post: { files: { preview: 'tile.jpg' }, id: index, tags: { all: index === 2 ? ['wings'] : [] }, votes: { score: index === 1 ? 100 : 0 } }
  }))
  const drawLevel = (tagArt, previous) => marginArt(tiles, marginStats(tiles, [], tagArt), [],
    false, () => 'board', (_, id) => id === 0, () => false, 600, previous)
  const full = new Map(drawLevel(true).map(item => [item.key, item]))
  assert.equal(full.get('board:2').tag, 'wings')
  const highlights = drawLevel(false, full)
  assert.deepEqual(highlights.map(item => item.priority), [0, 2])
})

test('tag drawings stay in column one, anchored or omitted, including after reflow', () => {
  const tiles = Array.from({ length: 40 }, (_, index) => ({
    index, left: index % 2 * 300, top: Math.floor(index / 2) * 400, height: 200,
    post: { files: { preview: 'tile.jpg' }, id: index, tags: { all: index === 0 ? ['wings'] : index === 1 ? ['cat_ears', 'sleeping'] : [] } }
  }))
  const stats = marginStats(tiles, [])
  const layout = (occupied, previous) => marginArt(tiles, stats, occupied, false,
    () => 'board', (_, id) => id === 5, () => false, 800, previous)
  const initial = new Map(layout([]).map(item => [item.key, item]))
  const anchor = initial.get('board:0').top
  assert.ok(anchor >= 60 && anchor <= 140)
  assert.ok(!initial.has('board:1'))
  assert.equal(initial.get('board:5').priority, 0)
  // A 44px nudge could clear this chapter, but would detach the drawing.
  assert.ok(!layout([anchor + 20], initial).some(item => item.tag))
  tiles[0].left = 300
  tiles[1].left = 0
  assert.deepEqual(layout([], initial).filter(item => item.tag).map(item => item.tag), ['cat_ears + sleeping'])
})

test('space decorative notes by viewport height, with longer pauses between comments', () => {
  const tags = rows => draw(rows).filter(item => item.tag)
  assert.equal(tags([['wings'], [], ['halo']]).length, 1)
  assert.equal(tags([['wings'], [], [], ['halo']]).length, 2)
  const rows = [['dog'], ...Array(10).fill([]), ['chibi']]
  assert.equal(tags(rows).length, 1)
  rows.splice(1, 0, [], [])
  assert.equal(tags(rows).length, 2)
})

test('sketch heights vary within the middle of the post and repeat for each seed', () => {
  for (const favorite of [false, true]) {
    const positions = Array.from({ length: 32 }, (_, id) => {
      const sample = () => draw([['wings']], { favorite, id })[0].top
      const top = sample()
      assert.equal(top, sample())
      assert.ok(top >= 60 && top <= 140)
      return top
    })
    assert.ok(Math.min(...positions) < 80 && Math.max(...positions) > 120)
  }
})

function contextual(rows, terms, { hidden = false, enabled = true, id = 1 } = {}) {
  const tiles = rows.map(({ board = 'board', character = [], artist = [], copyright = [], general = [] }, index) => ({
    board, index, left: index ? 200 : 0, top: 0, height: 300,
    post: { files: { preview: 'tile.jpg' }, id: id + index, tags: { all: [...character, ...artist, ...copyright, ...general], character, artist, copyright } }
  }))
  return marginArt(tiles, marginStats(tiles, terms, enabled), [], false, t => t.board,
    () => false, () => hidden, 800)[0]
}

test('character variations need a positive character match and respect privacy and explicit terms', () => {
  const rows = [{ character: ['hero'], general: ['alternate_costume'] }]
  const picks = Array.from({ length: 64 }, (_, id) => contextual(rows, ['hero'], { id }))
  assert.ok(picks.some(item => item?.tag === 'alternate_costume'))
  assert.ok(picks.some(item => !item?.tag))
  assert.deepEqual(picks, picks.map((_, id) => contextual(rows, ['hero'], { id })))
  for (const terms of [[], ['-hero'], ['other'], ['hero', 'alternate_costume']]) {
    assert.ok(!contextual(rows, terms)?.tag)
  }
  assert.ok(!contextual(rows, ['hero'], { hidden: true })?.tag)
  assert.ok(!contextual(rows, ['hero'], { enabled: false }))
})

test('artist notes need a strong baseline in the same board, artist and category', () => {
  const common = { character: ['hero'], copyright: ['comic'], artist: ['painter'] }
  const guest = { ...common, character: ['visitor'], general: ['cat_ears', 'sleeping'] }
  const rows = [guest, ...Array(99).fill(common)]
  const pick = (items, terms = ['painter']) => contextual(items, terms)?.study?.tag
  assert.equal(pick(rows), 'rare character')
  assert.equal(pick([{ ...common, copyright: ['other'] }, ...rows.slice(1)]), 'rare series')
  assert.equal(pick([{ ...guest, character: ['tanaka_(fate)'] }, ...rows.slice(1)]), 'tanaka_(fate)')
  assert.equal(pick(rows, ['painter', 'visitor']), 'cat_ears + sleeping')
  assert.equal(pick(rows.slice(0, 99)), 'cat_ears + sleeping')
  for (const change of [{ board: 'other' }, { artist: ['other'] }, { character: [] }]) {
    assert.equal(pick([...rows.slice(0, 99), { ...common, ...change }]), 'cat_ears + sleeping')
  }
  assert.equal(pick(rows.map((item, i) => ({ ...item, character: ['person_' + i] }))), 'cat_ears + sleeping')
  assert.equal(pick([guest, guest, ...rows]), 'cat_ears + sleeping')
  assert.ok(!contextual(rows, ['painter'], { hidden: true })?.tag)
})

test('occasional reactions share one repeatable roll with equal odds across NSFW tags', () => {
  const count = { extras: 0, nsfw: 0 }
  const mixed = new Set()
  for (let id = 1; id <= 500; id++) {
    const pick = (...tags) => draw([tags], { id })[0]?.tag
    const extra = pick('coffee')
    const spicy = pick('hickey')
    assert.equal(!!extra, !!spicy)
    assert.equal(!!extra, !!pick('coffee', 'hickey', 'frog', 'leash'))
    if (extra) count.extras++
    const nsfw = !!pick('after_sex')
    for (const tag of ['bondage', 'rope', 'leash', 'blindfold']) assert.equal(!!pick(tag), nsfw)
    if (nsfw) {
      count.nsfw++
      mixed.add(pick('leash', 'after_sex'))
    }
    assert.equal(pick('coffee', 'wings'), 'wings')
  }
  assert.ok(count.extras > 70 && count.extras < 135)
  assert.ok(count.nsfw < count.extras && count.nsfw > 40)
  assert.deepEqual(mixed, new Set(['leash', 'after_sex']))
})

test('skip placeholders and exhausted image fallbacks, including already placed sketches', () => {
  const tiles = Array.from({ length: 20 }, (_, index) => ({
    index, left: 0, height: 200, top: index * 300,
    post: { id: index, files: { preview: 'ok.jpg' }, tags: { all: index ? [] : ['wings'] } }
  }))
  const failed = new WeakSet()
  const layout = previous => marginArt(tiles, marginStats(tiles, [], true, undefined, failed), [],
    false, () => 'board', () => false, () => false, 600, previous)
  const initial = new Map(layout().map(item => [item.key, item]))
  assert.equal(initial.get('board:0').tag, 'wings')
  const post = tiles[0].post
  const shows = () => layout(initial).some(item => item.key === 'board:0')
  for (const state of ['hidden', 'banned']) {
    post.state = state
    assert.equal(shows(), false)
  }
  post.state = 'deleted'
  assert.equal(shows(), true)
  post.files = {}
  assert.equal(shows(), false)
  post.files = { sample: 'clip.webm' }
  assert.equal(shows(), false)
  post.files.preview = 'still.jpg'
  failed.add(post)
  assert.equal(shows(), false)
  failed.delete(post)
  assert.equal(shows(), true)
  for (const tile of tiles.slice(10)) tile.post.files = {}
  assert.equal(layout().some(item => item.tag === 'wings'), false)
})

test('nearby favorites shift vertically to avoid colliding with each other', () => {
  const tiles = [
    { index: 0, left: 0, top: 200, height: 100, post: { id: 1, files: { preview: 'a.jpg' }, tags: { all: [] } } },
    { index: 1, left: 200, top: 220, height: 100, post: { id: 2, files: { preview: 'b.jpg' }, tags: { all: [] } } },
  ]
  const placed = marginArt(tiles, marginStats(tiles, [], false), [], false, () => 'board', () => true, () => false, 600)
  assert.equal(placed.length, 2)
  assert.ok(Math.abs(placed[0].top - placed[1].top) >= 56)
})
