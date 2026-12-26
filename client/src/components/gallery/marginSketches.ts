import type { CollectionAxis } from './collectionAxis'
import { marginContext } from './marginContext.ts'
import { artistNotes, characterNotes, studies, type Study } from './sketchbookSamples.ts'
import type { Tile } from '@/modules/galleryLayout'

// Small pen strokes drawn for the 16px gutter. Each motif has a 16 × 32 canvas.
export const sketches = {
  heart: 'M9 22C6 18 0 15 2 10Q4 6 8 12C10 3 19 8 9 22L8 24',
  hearts: 'M6 15Q-2 7 3 5Q5 4 6 8C12 0 14 9 6 15M10 26Q3 19 7 18L10 20C14 14 17 20 10 26',
  love: 'M8 23C-4 12 5 7 8 14C13 5 18 13 8 23M3 4L4 9M1 7L6 6M13 21L12 27M10 24H15',
  star: 'M2 14L14 12L4 22L7 7L13 21L1 14M9 3L10 1M13 6L15 4',
  crown: 'M3 20L1 10L6 15L8 6L10 14L15 9L13 19L3 20M4 23L13 22',
  gap: 'M8 1L7 5M7 9L7 11M3 15Q6 10 12 14C18 20 5 24 3 19S12 14 9 18L7 18M8 24L8 26M7 29L7 31',
  cat_ears: 'M3 13L2 6L7 10L10 10L14 6L13 14Q16 22 8 22Q0 22 3 13M5 14V16M11 14V16M7 18Q8 19 9 18M1 17L4 18M12 18L15 17',
  rain: 'M5 5L2 11M11 3L7 12M14 9L12 14M8 15C7 19 1 24 7 26Q14 27 8 15',
  snow: 'M8 7L8 24M2 12L14 20M2 20L14 11M5 9L8 12L11 9M5 22L8 20L11 22M2 15L5 14L4 11M12 21L11 18L14 17',
  sleeping: 'M5 5L14 4L6 12L14 11M2 16L8 15L3 21L9 20M9 24L13 23L10 28L14 27',
  moon: 'M11 5C-3 7 0 28 15 23Q3 18 11 5M12 9V15M9 12H15',
  butterfly: 'M8 15C-1 0-1 16 5 16C-2 23 6 27 8 18C11 27 17 20 11 16C18 14 16 1 8 15M8 13V20M6 9L8 13L10 9',
  cherry_blossoms: 'M6 11Q3 3 7 5L8 7L10 5Q13 6 10 11Q16 8 15 13L13 14L14 16Q13 18 10 16Q13 22 9 21L8 19L6 21Q3 20 6 16Q0 19 1 14L3 13L1 11Q1 9 6 11ZM8 13L8 14M12 25Q7 24 9 29Q12 28 12 25',
  fish: 'M1 15Q6 8 11 14L15 10L14 19L11 16Q5 23 1 15ZM4 15H4.4M6 12Q8 15 6 18M4 8Q1 9 2 6T4 8M7 3H7.4M3 23Q6 21 9 23T14 23',
  bow: 'M7 13Q0 5 1 13T7 16Q8 18 10 15Q16 20 15 12Q15 6 10 13ZM6 14L3 13M11 14L13 13M7 17Q6 22 2 24L5 24L6 27L8 21M10 17Q10 22 14 23L12 24L12 26',
  ghost: 'M2 23Q0 6 8 6Q15 6 14 18L15 24L11 21L8 25L5 22ZM5 12V14M11 12V14M7 17Q8 15 9 17T7 17M2 4L1 2M12 3L14 1',
  musical_note: 'M6 21L5 8L14 5L14 19C13 15 6 21 11 22Q14 22 14 19M5 11L14 8M6 21C5 18 0 22 2 24Q6 26 6 21',
  tanaka: 'M8 10C7 3 1 2 2 7M1 22Q0 10 8 10Q16 10 15 22L13 21Q8 28 3 21ZM2 15L6 12L6 15L10 12L14 15M5 18V20M11 18V20M7 22H9',
  signature: 'M2 4L3 14L13 13L14 3L2 4M8 4V13M3 9L13 8M2 19L3 25L13 24L14 18L2 19M8 16L8 30',
  swirl: 'M2 17C0 7 14 5 14 14S4 24 4 16S13 11 10 16L8 17M6 25L10 24',
}
export const alternates: typeof sketches = {
  heart: 'M6 24Q-2 7 4 9Q7 9 7 13C12 3 19 10 11 18L6 24M5 19L3 13',
  hearts: 'M5 24C-2 11 5 10 6 16C11 9 15 15 5 24M11 12C3 9 8 4 10 7C12 2 17 6 11 12',
  love: 'M9 21C-3 15 1 8 7 12Q12 4 13 12Q13 15 9 21M3 4L5 7M10 3L9 6M15 5L13 7M5 24L13 21',
  star: 'M8 5Q8 14 15 15Q8 16 7 26Q7 17 1 16Q7 15 8 5M2 5V10M0 7H4M13 21V26M11 24L15 23',
  crown: 'M4 21L1 11L6 14L7 7L10 13L14 10L13 18ZM5 23L13 20M2 7L3 8M6 3L7 4M12 5L11 7',
  gap: 'M7 1L8 6M3 10Q12 7 11 12T5 18Q2 20 12 20M4 24L10 23M8 27V31',
  cat_ears: 'M2 16L1 9L6 12L9 11L13 6L14 15Q16 21 9 22T2 16M4 17L6 15M10 15L12 16M7 18Q9 21 10 18M2 22L4 21M13 20L15 21',
  rain: 'M4 4Q4 6 2 9Q0 13 4 13Q8 12 4 4M12 10Q6 19 11 19Q16 19 12 10M5 19L3 25M9 23L8 27',
  snow: 'M4 4L10 17M1 12L13 8M2 7L12 14M5 16L9 4M11 20V28M7 24H15M8 21L14 27M8 27L14 21',
  sleeping: 'M2 6Q6 4 11 6L3 14L12 13M2 11L10 9M6 19L13 17L8 24L14 23M5 22L12 20',
  moon: 'M4 6C18 8 17 24 3 24Q14 15 4 6M2 12L4 17M1 15L6 14M12 4L14 3',
  butterfly: 'M7 16Q-2 4 2 17L5 18Q2 26 8 20Q16 24 12 16Q18 2 10 9L7 16M6 14L9 21M4 11L7 14L8 9',
  cherry_blossoms: 'M7 13Q3 7 7 6L8 8L10 6Q13 8 10 13Q17 10 14 16L11 16Q16 21 10 22L8 18Q6 25 3 20L5 17Q0 18 1 13L3 14L4 12ZM8 15H8.5M2 8Q0 4 4 3L2 8M13 25Q14 29 10 29Z',
  fish: 'M5 16Q8 6 15 13Q13 21 6 19L2 24L3 19L1 15ZM12 14H12.4M10 11Q8 15 11 18M6 13L5 9L10 10M13 8Q10 6 13 5Q16 6 13 8M9 2H9.4',
  bow: 'M6 14Q0 3 1 13L2 18L6 16L9 17Q16 21 15 16L14 9L9 14ZM6 14L6 16M10 14L9 17M7 17Q7 25 2 24T4 20M9 18Q12 22 11 27M4 6L5 8M10 5L9 8',
  ghost: 'M14 15C16 1 3 4 3 12Q4 21 1 22Q9 27 13 19L15 17M6 11L7 12L5 13M11 11V13M7 15Q8 18 10 15M4 16L6 18M13 24L12 28M15 25V27',
  musical_note: 'M9 22L8 4C9 10 17 8 13 16Q12 12 9 12M9 22C8 17 0 22 3 25Q8 28 9 22M3 8V14M1 11H5',
  tanaka: 'M8 10C9 2 16 2 14 7M1 22Q0 10 8 10Q16 10 15 22L13 21Q8 29 3 21ZM2 15L6 12L6 15L10 12L14 15M3.5 19L5 17.5L6 19M10 19L11 17.5L12.5 19M6 21H10Q8 26 6 21Z',
  signature: 'M2 6L3 12L14 10L13 4L2 6M7 2L9 16M3 20L4 30L13 29L12 19L3 20M3 25L12 24M7 20L8 29',
  swirl: 'M8 4C-2 9 14 10 12 14S1 15 3 19S14 18 12 23L6 28M5 24L6 28H10',
}
export const arrows = [
  'M3 21Q8 5 38 6M28 2L39 6 30 14',
  'M3 7Q18 22 38 10M26 6L39 10 31 21M5 13L11 17',
  'M2 14L11 13Q25 12 17 5C9 1 9 18 23 14L39 9M29 4L39 9 33 18',
  'M3 16L36 8M6 19L27 13M25 3L39 8 27 19',
  'M3 12L9 7L13 15L18 9L21 15L38 11M29 4L39 11 30 18',
  'M4 20Q11 8 36 11M26 4L39 11 26 19ZM7 2V9M3 6H11',
]
type Motif = keyof typeof sketches
export const rareTags = [
  'cat_ears', 'rain', 'snow', 'sleeping', 'moon', 'butterfly', 'cherry_blossoms',
  'fish', 'bow', 'ghost', 'musical_note'
] as const satisfies readonly Motif[]
export const tanakaTag = 'tanaka_(fate)'
type Ink = { motif: Motif; study?: never } | { study: Study; motif?: never }
type Rule = { chance: number; tag: string; parts: string[]; forms: Map<number, Ink[]> }

// Weight forms, not phrases. Adding more captions shouldn't crowd out drawings.
const comments = new Set([...characterNotes, ...artistNotes].filter(note => note.text))
const rules = new Map<string, Rule>()
function register(tag: string, weight: number, ink: Ink, chance = 1) {
  const rule = rules.get(tag) ?? { tag, chance, parts: tag.split(' + '), forms: new Map<number, Ink[]>() }
  const variants = rule.forms.get(weight) ?? []
  variants.push(ink)
  rule.forms.set(weight, variants)
  rules.set(tag, rule)
}
for (const motif of rareTags) register(motif, 50, { motif })
for (const motif of ['tanaka', 'signature'] as const) register(tanakaTag, 50, { motif })
for (const group of studies) {
  for (const study of group.items) {
    if (group.commentary || (group.chance && study.text)) comments.add(study)
    const weight = group.kaomoji ? 10 : !study.text ? 50 : /[ぁ-ヿ田中]/.test(study.text) ? 25 : 15
    register(study.tag, weight, { study }, group.chance)
  }
}
const byFirstTag = new Map<string, Rule[]>()
for (const rule of rules.values()) {
  const first = rule.parts[0]
  byFirstTag.set(first, [...(byFirstTag.get(first) ?? []), rule])
}

function chooseInk(rule: Rule, seed: number) {
  const total = [...rule.forms.keys()].reduce((sum, weight) => sum + weight, 0)
  let pick = (seed >>> 8) % total
  for (const [weight, variants] of rule.forms) {
    if (pick < weight) return variants[(seed >>> 1) % variants.length]
    pick -= weight
  }
  throw new Error('Empty margin rule')
}

export const strokes = ['M2 5Q6 3 14 3', 'M1 4L14 2M5 6L12 5', 'M1 5Q4 1 7 4T15 3', 'M2 3L13 5L5 5L12 2']

export function seedFor(board: string, id: number) {
  let n = id
  for (const char of board) n = Math.imul(n ^ char.charCodeAt(0), 16777619)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return (n ^ (n >>> 16)) >>> 0
}

export function marginStats(tiles: Tile[], terms: string[], tagArt = true,
  source: (tile: Tile) => string = tile => tile.board ?? '',
  failed: WeakSet<Tile['post']> = new WeakSet()) {
  const available = tiles.map(({ post }) => {
    const { preview, sample } = post.files
    return post.state !== 'hidden' && post.state !== 'banned' && !failed.has(post) &&
      !!(preview || (sample && !/\.(?:mp4|webm)(?:[?#]|$)/i.test(sample)))
  })
  const pictures = tiles.filter((_, i) => available[i])
  const searched = new Set(terms.map(term => term.toLowerCase().replace(/^[-~]+/, '')))
  // Count each conjunction independently, even if a member is common or searched.
  const counts = new Map<Rule, number>()
  const matches = !tagArt ? [] : tiles.map(({ post }, i) => {
    if (!available[i]) return []
    const tags = post.tags?.all ?? []
    const found: Rule[] = []
    for (const tag of tags) {
      const options = byFirstTag.get(tag)
      if (!options) continue
      for (const rule of options) {
        if (rule.parts.every(part => searched.has(part))) continue
        if (rule.parts.length > 1 && !rule.parts.every(part => tags.includes(part))) continue
        counts.set(rule, (counts.get(rule) ?? 0) + 1)
        found.push(rule)
      }
    }
    return found
  })
  const rare = matches.map(found => found.filter(rule => counts.get(rule)! < pictures.length * .1))
  const scores = pictures.map(t => t.post.votes?.score).filter(Number.isFinite).sort((a, b) => b - a)
  const gaps: number[] = []
  for (let i = 1; i < tiles.length; i++) {
    if (!available[i] || !available[i - 1]) continue
    const gap = gapBefore(tiles, i)
    if (gap > 0) gaps.push(gap)
  }
  gaps.sort((a, b) => a - b)
  return {
    rare, counts, tagArt, available,
    context: tagArt ? marginContext(pictures, terms, searched, source) : undefined,
    high: scores.length >= 12 ? Math.max(0, scores[Math.ceil(scores.length * .05)]) : Infinity,
    gap: Math.max(86400000, (gaps[Math.floor(gaps.length / 2)] ?? Infinity) * 12)
  }
}

function gapBefore(tiles: Tile[], i: number) {
  return Math.abs(Date.parse(tiles[i].post.createdAt ?? '') - Date.parse(tiles[i - 1].post.createdAt ?? ''))
}

type Candidate = Ink & { key: string; top: number; seed: number; priority: number; count: number; tag?: string }
export type Drawing = Candidate & { offset: number }

export function marginArt(all: Tile[], stats: ReturnType<typeof marginStats>,
  occupied: number[], chronological: boolean, source: (tile: Tile) => string,
  favorite: (board: string, id: number) => boolean | undefined, hidden: (post: Tile['post']) => boolean,
  viewportHeight: number, previous: ReadonlyMap<string, Drawing> = new Map(), collection?: CollectionAxis) {
  const candidates: Candidate[] = []
  const retained: Drawing[] = []
  for (const tile of all) {
    const { post, index } = tile
    if (!stats.available[index]) continue
    const board = source(tile)
    const seed = seedFor(board, post.id)
    const key = board + ':' + post.id
    // Mix separately from candidate ranking so winning seeds don't all sit high.
    // Leave room for the longest caption and keep the anchor on the same tile.
    const drift = Math.max(0, Math.min(tile.height * .2, tile.height / 2 - 52))
    const bias = (Math.imul(seed, 0x9e3779b1) >>> 0) / 0x80000000 - 1
    const top = tile.top + tile.height / 2 + Math.round(drift * bias)
    const liked = !!favorite(board, post.id)
    if (collection?.milestones && !hidden(post)) {
      const n = collection.number(board, post.id)!
      const rank = collection.oldest ? n : collection.count - n + 1
      const older = collection.oldest ? -1 : 1
      const streak = (field: 'artist' | 'character') => post.tags?.[field]?.some(tag =>
        [1, 2].every(step => {
          const prior = all[index + step * older]
          return prior && source(prior) === board && stats.available[prior.index] && !hidden(prior.post)
            && prior.post.tags?.[field]?.includes(tag)
        }))
      const text = rank === 1 ? 'first love!' : [10, 100, 500, 1000, 5000, 10000].includes(rank) ? rank + '!'
        : tile.left === 0 && seed % 5 === 0 ? streak('character') ? 'again?' : streak('artist') ? 'a fan huh?' : undefined : undefined
      if (text) {
        candidates.push({ key, seed, top, priority: 1, count: 0, study: { tag: 'favorites', text } })
        continue
      }
    }
    const saved = previous.get(key)
    const canDecorate = stats.tagArt && tile.left === 0
    // Paging changes rarity, scores and gaps. Keep the chosen ink and its
    // offset relative to the tile, but honor live favorites and visibility.
    if (saved && saved.study?.tag !== 'favorites' && (canDecorate || saved.priority <= 2) && liked === (saved.priority === 0) && (!saved.tag ||
      (!hidden(post) && saved.tag.split(' + ').every(tag => post.tags?.all?.includes(tag))))) {
      retained.push({ ...saved, top })
      continue
    }
    const add = (motif: Motif, priority: number) => candidates.push({ key, seed, top, motif, priority, count: 0 })
    if (liked) add((['heart', 'hearts', 'love'] as const)[seed % 3], 0)
    else if (chronological && stats.available[index - 1] && gapBefore(all, index) > stats.gap) add('gap', 1)
    else if (post.votes?.score > stats.high) add((seed >>> 1) % 2 ? 'star' : 'crown', 2)
    else if (canDecorate) {
      const visible = !hidden(post)
      const context = visible && stats.context?.(tile, seed)
      if (context) candidates.push({ key, seed, top, priority: 3, ...context })
      const options = visible ? stats.rare[index] : []
      if (visible && !context && !options.length && seed % 97 === 0) add('swirl', 8)
      // One roll per post. Having several related tags never buys extra chances.
      const roll = (Math.imul(seed, 0x27d4eb2d) >>> 0) / 0x100000000
      for (let i = 0; i < options.length; i++) {
        const rule = options[(i + seed) % options.length]
        if (roll >= 1 / rule.chance) continue
        const priority = rule.parts.length > 1 ? 4 : rule.tag === tanakaTag ? 5
          : rule.chance > 1 ? 7 : 6
        candidates.push({ key, seed, top, priority, count: stats.counts.get(rule)!, tag: rule.tag, ...chooseInk(rule, seed) })
      }
    }
  }
  // The layout covers all loaded rows. Bound collision checks to nearby bands.
  const bands = new Map<number, Drawing[]>()
  const reserved = new Map<number, number[]>()
  const band = (y: number) => Math.floor(y / 600)
  for (const y of occupied) {
    const row = band(y)
    if (!reserved.has(row)) reserved.set(row, [])
    reserved.get(row)!.push(y)
  }
  // Only decorative ink competes for this space. A comment gets a longer
  // pause before the next comment, without suppressing ordinary sketches.
  const page = Math.max(240, viewportHeight)
  const decorations = new Map<number, Drawing[]>()
  function crowded(item: Candidate) {
    const row = Math.floor(item.top / page)
    const comment = item.study && comments.has(item.study)
    const radius = comment ? 4 : 2
    for (let i = row - radius; i <= row + radius; i++) {
      for (const other of decorations.get(i) ?? []) {
        const pages = comment && other.study && comments.has(other.study) ? 4
          : item.tag === other.tag ? 2 : .8
        if (Math.abs(other.top - item.top) < page * pages) return true
      }
    }
    return false
  }
  const placed: Drawing[] = []
  function place(item: Candidate, offset?: number) {
    const decorative = item.priority > 2
    if (decorative && crowded(item)) return
    const spacing = (other: Drawing) => item.priority === 0 && other.priority === 0 ? 56 : 180
    const row = band(item.top)
    const rows = [row - 1, row, row + 1]
    const nearby = rows.flatMap(n => bands.get(n) ?? [])
    if (offset === undefined && nearby.some(other => Math.abs(other.top - item.top) < spacing(other))) return
    const extra = item.study?.text ? 34 : 0
    const blocks = rows.flatMap(n => reserved.get(n) ?? [])
    const offsets = decorative ? [0] : offset ? [offset, 0, -offset] : [0, 44, -44]
    const shift = offsets.find(delta => {
      const y = item.top + delta
      return y >= 18 + extra && blocks.every(at => y < at - 28 - extra || y > at + 114 + extra) &&
        nearby.every(other => Math.abs(other.top - y) >= spacing(other))
    })
    if (shift === undefined) return
    const drawing = { ...item, top: item.top + shift, offset: shift }
    const target = band(drawing.top)
    if (!bands.has(target)) bands.set(target, [])
    bands.get(target)!.push(drawing)
    if (decorative) {
      const row = Math.floor(drawing.top / page)
      if (!decorations.has(row)) decorations.set(row, [])
      decorations.get(row)!.push(drawing)
    }
    placed.push(drawing)
  }
  // Reserve existing positions before any new arrivals, including favorites.
  for (const item of retained) place(item, item.offset)
  candidates.sort((a, b) => a.priority - b.priority || a.count - b.count || a.seed - b.seed)
  for (const item of candidates) place(item)
  return placed
}
