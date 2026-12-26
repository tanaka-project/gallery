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
export const rareTags = ['cat_ears', 'rain', 'snow', 'sleeping'] as const
export const strokes = ['M2 5Q6 3 14 3', 'M1 4L14 2M5 6L12 5', 'M1 5Q4 1 7 4T15 3', 'M2 3L13 5L5 5L12 2']

export function seedFor(board: string, id: number) {
  let n = id
  for (const char of board) n = Math.imul(n ^ char.charCodeAt(0), 16777619)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return (n ^ (n >>> 16)) >>> 0
}

export function marginStats(tiles: Tile[], terms: string[]) {
  const searched = new Set(terms.map(term => term.toLowerCase().replace(/^[-~]+/, '')))
  const rare = rareTags.filter(tag => !searched.has(tag) &&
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
    else if (post.votes?.score > stats.high) add((seed >>> 1) % 2 ? 'star' : 'crown', 2)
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
