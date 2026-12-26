import type { Tile } from '@/modules/galleryLayout'
import { artistNotes, characterNotes, type Study } from './sketchbookSamples.ts'

function indexNotes(notes: Study[]) {
  const groups = new Map<string, Study[]>()
  for (const note of notes) groups.set(note.tag, [...(groups.get(note.tag) ?? []), note])
  return groups
}
const variations = indexNotes(characterNotes)
const guests = indexNotes(artistNotes)
const categories = ['character', 'copyright'] as const
type Category = typeof categories[number]

function distribution() {
  return { total: 0, peak: 0, counts: new Map<string, number>() }
}
type Sample = Record<Category, ReturnType<typeof distribution>>

// The board supplies tag categories. Never infer a character from a missing
// attribute, or mistake a board-wide count for the artist's own distribution.
export function marginContext(tiles: Tile[], terms: string[], searched: Set<string>, source: (tile: Tile) => string) {
  const positive = new Set(terms.filter(t => !t.startsWith('-')).map(t => t.replace(/^~/, '').toLowerCase()))
  if (!positive.size) return
  const matches = (tag: string) => positive.has(tag)
  const samples = new Map<string, Sample>()
  const artistKey = (tile: Tile) => {
    const artist = tile.post.tags?.artist?.find(matches)
    return artist && JSON.stringify([source(tile), artist])
  }
  if (tiles.length >= 100) {
    for (const tile of tiles) {
      const key = artistKey(tile)
      if (!key) continue
      let sample = samples.get(key)
      if (!sample) {
        sample = { character: distribution(), copyright: distribution() }
        samples.set(key, sample)
      }
      for (const category of categories) {
        const tags = tile.post.tags[category]
        if (!tags?.length) continue
        const bucket = sample[category]
        bucket.total++
        for (const tag of tags) {
          const n = (bucket.counts.get(tag) ?? 0) + 1
          bucket.counts.set(tag, n)
          bucket.peak = Math.max(bucket.peak, n)
        }
      }
    }
  }

  return (tile: Tile, seed: number) => {
    const tags = tile.post.tags
    if (!tags) return
    const roll = Math.imul(seed, 0x85ebca6b) >>> 0
    const pick = (notes: Study[]) => notes[(roll >>> 8) % notes.length]
    if (tags.character?.some(matches)) {
      const changes = tags.all.filter(tag => variations.has(tag) && !searched.has(tag))
      if (changes.length && roll % 4 !== 0) {
        const tag = changes[(roll >>> 16) % changes.length]
        const notes = variations.get(tag)!
        // A perfect score is an occasional aside, even among costume changes.
        const study = pick(notes)
        return { tag, study: study.text === '10/10' && roll % 5 ? notes[0] : study, count: 0 }
      }
    }
    const key = artistKey(tile)
    const sample = key && samples.get(key)
    if (!sample) return
    for (const category of categories) {
      const { total, peak, counts } = sample[category]
      if (total < 100 || peak < total * .25) continue
      const ceiling = total * (total < 250 ? .02 : .01)
      const tag = tags[category]?.find(t => !searched.has(t) && counts.get(t)! <= ceiling)
      if (!tag) continue
      const kind = category === 'character' ? 'rare character' : 'rare series'
      const study = pick(guests.get(tag) ?? guests.get(kind)!)
      return { tag, study, count: counts.get(tag)! }
    }
  }
}
