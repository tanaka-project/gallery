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
  swirl: 'M2 17C0 7 14 5 14 14S4 24 4 16S13 11 10 16L8 17M6 25L10 24',
}
type Motif = keyof typeof sketches
const motifs = ['cat_ears', 'rain', 'snow', 'sleeping'] as const
export const strokes = ['M2 5Q6 3 14 3', 'M1 4L14 2M5 6L12 5', 'M1 5Q4 1 7 4T15 3', 'M2 3L13 5L5 5L12 2']

export function seedFor(board: string, id: number) {
  let n = id
  for (const char of board) n = Math.imul(n ^ char.charCodeAt(0), 16777619)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return (n ^ (n >>> 16)) >>> 0
}

export function marginStats(tiles: Tile[], terms: string[]) {
  const searched = new Set(terms.map(term => term.toLowerCase().replace(/^[-~]+/, '')))
  const rare = motifs.filter(tag => !searched.has(tag) &&
    tiles.filter(t => t.post.tags?.all?.includes(tag)).length < tiles.length * .1)
  const scores = tiles.map(t => t.post.votes?.score).filter(Number.isFinite).sort((a, b) => b - a)
  const gaps: number[] = []
  for (let i = 1; i < tiles.length; i++) {
    const gap = gapBefore(tiles, i)
    if (gap > 0) gaps.push(gap)
  }
  gaps.sort((a, b) => a - b)
  return {
    rare,
    high: scores.length >= 12 ? Math.max(0, scores[Math.ceil(scores.length * .05)]) : Infinity,
    gap: Math.max(86400000, (gaps[Math.floor(gaps.length / 2)] ?? Infinity) * 12)
  }
}

function gapBefore(tiles: Tile[], i: number) {
  return Math.abs(Date.parse(tiles[i].post.createdAt ?? '') - Date.parse(tiles[i - 1].post.createdAt ?? ''))
}

export function marginArt(screen: Tile[], all: Tile[], stats: ReturnType<typeof marginStats>,
  occupied: number[], chronological: boolean, source: (tile: Tile) => string,
  favorite: (board: string, id: number) => boolean | undefined, hidden: (post: Tile['post']) => boolean) {
  const candidates: { key: string; top: number; seed: number; motif: Motif; priority: number }[] = []
  for (const tile of screen) {
    const { post, index } = tile
    const board = source(tile)
    const seed = seedFor(board, post.id)
    const key = board + ':' + post.id
    const top = tile.top + tile.height / 2
    const add = (motif: Motif, priority: number) => candidates.push({ key, seed, top, motif, priority })
    if (favorite(board, post.id)) add((['heart', 'hearts', 'love'] as const)[seed % 3], 0)
    else if (chronological && index && gapBefore(all, index) > stats.gap) add('gap', 1)
    else if (post.votes?.score > stats.high) add(seed % 2 ? 'star' : 'crown', 2)
    else {
      const tag = !hidden(post) && stats.rare.find(tag => post.tags?.all?.includes(tag))
      if (tag) add(tag, 3)
      else if (seed % 97 === 0) add('swirl', 4)
    }
  }
  const placed: typeof candidates = []
  for (const item of candidates.sort((a, b) => a.priority - b.priority || a.seed - b.seed)) {
    const spacing = item.priority === 0 ? 56 : 180
    if (placed.some(other => Math.abs(other.top - item.top) < spacing)) continue
    const top = [item.top, item.top + 44, item.top - 44].find(y =>
      y >= 18 && occupied.every(at => y < at - 28 || y > at + 114) &&
      placed.every(other => Math.abs(other.top - y) >= spacing))
    if (top !== undefined) placed.push({ ...item, top })
  }
  return placed
}
