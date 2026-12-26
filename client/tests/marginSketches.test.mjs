import assert from 'node:assert/strict'
import test from 'node:test'
import { marginArt, marginStats } from '../src/kitchen/marginSketches.ts'
import { studies } from '../src/kitchen/sketchbookSamples.ts'

function draw(rows, { terms = [], hide = false, favorite = false, occupied = [], id = 1 } = {}) {
  const tiles = Array.from({ length: 40 }, (_, index) => ({
    index, top: 200 * index, height: 200,
    post: { id: id + index, tags: { all: rows[index] ?? [] } }
  }))
  return marginArt(tiles.slice(0, rows.length), tiles, marginStats(tiles, terms), occupied,
    false, () => 'danbooru', () => favorite, () => hide)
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
  const far = draw([['fire'], [], [], ['fire']])
  assert.equal(far.filter(item => item.tag).length, 2)
  const fallback = draw([['fire'], ['fire', 'book'], ['book'], ['book']])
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
