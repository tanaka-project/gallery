// Fake data for the search panel prototype (/kitchen/search-panel). A seeded
// library of posts with tags that belong together (a series, its
// characters, an artist and general tags), so narrowing a search behaves
// like a real one. Nothing here reaches a board or the server.

export type Category = 'character' | 'copyright' | 'artist' | 'general' | 'meta'
export type ScopeKind = 'all' | 'yours' | 'board'

export interface Scope {
  id: string
  label: string
  kind: ScopeKind
  /** For a board: how many posts it holds, as a board-wide count would read. */
  size?: number
}

export interface FakePost {
  id: number
  tags: string[]
  hue: number
  rating: 'safe' | 'sensitive' | 'questionable' | 'explicit'
  /** Days ago it was saved. */
  saved: number
  width: number
  height: number
  score: number
  favorites: number
  filetype: string
  /** Days ago it was posted. */
  posted: number
  /** The board it came from, for your own posts. */
  board: string
}

export interface ListTag {
  name: string
  category: Category
  count?: number
}

export const scopes: Scope[] = [
  { id: 'all', label: 'All boards', kind: 'all' },
  { id: 'favorites', label: 'Favorites', kind: 'yours' },
  { id: 'album-1', label: 'Mixed picks', kind: 'yours' },
  { id: 'album-2', label: 'Wallpapers', kind: 'yours' },
  { id: 'danbooru', label: 'Danbooru', kind: 'board', size: 9_100_000 },
  { id: 'konachan', label: 'Konachan.net', kind: 'board', size: 310_000 },
  { id: 'yandere', label: 'yande.re', kind: 'board', size: 1_200_000 }
]

const series: { name: string; hue: number; characters: string[] }[] = [
  { name: 'sousou no frieren', hue: 160, characters: ['frieren', 'fern (sousou no frieren)', 'stark (sousou no frieren)', 'himmel (sousou no frieren)'] },
  { name: 'blue archive', hue: 205, characters: ['shiroko (blue archive)', 'hoshino (blue archive)', 'arona (blue archive)', 'yuuka (blue archive)'] },
  { name: 'goddess of victory: nikke', hue: 350, characters: ['anis (nikke)', 'mint (nikke)', 'rapi (nikke)'] },
  { name: 'kusuriya no hitorigoto', hue: 30, characters: ['maomao (kusuriya no hitorigoto)', 'jinshi (kusuriya no hitorigoto)'] },
  { name: 'fate/kaleid liner prisma illya', hue: 290, characters: ['illyasviel von einzbern', 'miyu edelfelt', 'chloe von einzbern'] },
  { name: 'original', hue: 50, characters: [] }
]
const artists = ['xyyy', 'dy.jpeg', 'bkub', 'eryuhe', 'flamesoar (mq92598)', 'tagme (artist)', 'void_0', 'mignon']
const general = [
  '1girl', 'solo', 'long hair', 'smile', 'looking at viewer', 'twintails', 'pointy ears', 'elf', 'outdoors', 'sky',
  'flower', 'holding staff', 'school uniform', 'halo', 'gun', 'blush', 'open mouth', 'white hair', 'purple hair',
  'blue eyes', 'red eyes', 'cloud', 'night', 'from behind', 'upper body', 'full body', 'hat', 'dress', 'hood', 'snow'
]
const meta = ['highres', 'absurdres', 'commentary request', 'translated']

export const categories = new Map<string, Category>()
for (const item of series) {
  categories.set(item.name, 'copyright')
  for (const character of item.characters) categories.set(character, 'character')
}
for (const name of artists) categories.set(name, 'artist')
for (const name of general) categories.set(name, 'general')
for (const name of meta) categories.set(name, 'meta')

/** A board-wide count for a tag, steady across renders. */
export function boardCount(tag: string, scope: Scope) {
  let hash = 0
  for (const char of tag) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  const share = categories.get(tag) === 'general' ? 0.02 + (hash % 300) / 1000 : (hash % 90 + 3) / 20_000
  return Math.round((scope.size ?? 0) * share)
}

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(next: () => number, items: T[]) {
  return items[Math.floor(next() * items.length)]
}

/** The library for one scope: a few hundred posts for a board's first pages, fewer for favorites and albums. */
export function postsFor(scope: Scope): FakePost[] {
  const sizes: Record<string, number> = { favorites: 140, 'album-1': 24, 'album-2': 36 }
  const next = random([...scope.id].reduce((sum, char) => sum + char.charCodeAt(0), 7))
  const ratings: FakePost['rating'][] = ['safe', 'safe', 'safe', 'sensitive', 'sensitive', 'questionable', 'explicit']
  return Array.from({ length: sizes[scope.id] ?? 120 }, (_, index) => {
    const item = next() < 0.86 ? series[Math.floor(Math.pow(next(), 1.6) * (series.length - 1))] : series[series.length - 1]
    const tags = new Set<string>([item.name])
    if (item.characters.length) tags.add(pick(next, item.characters))
    if (item.characters.length > 1 && next() < 0.25) tags.add(pick(next, item.characters))
    tags.add(artists[Math.floor(Math.pow(next(), 1.8) * artists.length)])
    if (item.name === 'sousou no frieren') { tags.add('pointy ears'); tags.add('elf') }
    tags.add(tags.size > 3 ? 'multiple girls' : next() < 0.85 ? '1girl' : 'solo')
    const extra = 3 + Math.floor(next() * 5)
    while (tags.size < extra + 4) tags.add(general[Math.floor(Math.pow(next(), 1.4) * general.length)])
    if (next() < 0.7) tags.add('highres')
    if (next() < 0.3) tags.add('commentary request')
    const [width, height] = pick(next, [[1920, 1080], [2560, 1440], [3840, 2160], [1200, 1600], [2480, 3508], [1000, 1000], [850, 1200], [4093, 2894]])
    const score = Math.round(Math.pow(next(), 2.2) * 600)
    return {
      id: 1000 + index,
      tags: [...tags],
      hue: (item.hue + Math.floor(next() * 40) - 20 + 360) % 360,
      rating: pick(next, ratings),
      saved: index * 3,
      width,
      height,
      score,
      favorites: Math.round(score * (1.2 + next())),
      filetype: pick(next, ['jpg', 'jpg', 'jpg', 'png', 'png', 'gif', 'webm', 'mp4']),
      posted: Math.floor(Math.pow(next(), 1.5) * 1500),
      board: pick(next, ['danbooru', 'danbooru', 'konachan', 'yandere'])
    }
  })
}
categories.set('multiple girls', 'general')

/** Whether a post matches the terms: a tag, -tag or tag* prefix. */
export function matches(post: FakePost, terms: string[]) {
  return terms.every((term) => {
    const excluded = term.startsWith('-')
    const name = excluded ? term.slice(1) : term
    const has = name.endsWith('*')
      ? post.tags.some((tag) => tag.startsWith(name.slice(0, -1)))
      : post.tags.includes(name)
    return excluded ? !has : has
  })
}

const order: Category[] = ['character', 'copyright', 'artist', 'general']

/** The tags of the found posts, most common first per category, without the chosen ones and meta tags. */
export function resultTags(found: FakePost[], terms: string[], scope: Scope): ListTag[] {
  const counts = new Map<string, number>()
  for (const post of found) for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  const chosen = new Set(terms.map((term) => term.replace(/^-/, '')))
  const tags = [...counts]
    .filter(([name, count]) => !chosen.has(name) && categories.get(name) !== 'meta' && count < found.length)
    .map(([name, count]) => ({
      name,
      category: categories.get(name) ?? 'general',
      count: scope.kind === 'yours' ? count : scope.kind === 'board' ? boardCount(name, scope) : undefined,
      local: count
    }))
  return tags
    .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || b.local - a.local)
    .map(({ local: _, ...tag }) => tag)
}

/** Suggestions for typed text: names that start with it first, then names that contain it. */
export function suggestions(typed: string, found: FakePost[], scope: Scope): ListTag[] {
  const text = typed.trim().toLowerCase().replace(/^-/, '').replace(/ /g, '_')
  if (!text) return []
  const counts = new Map<string, number>()
  for (const post of found) for (const tag of post.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
  const pool = scope.kind === 'yours' ? [...counts.keys()] : [...categories.keys()]
  return pool
    .filter((name) => name.replace(/ /g, '_').includes(text))
    .map((name) => ({
      name,
      category: categories.get(name) ?? 'general',
      count: scope.kind === 'yours' ? counts.get(name) : scope.kind === 'board' ? boardCount(name, scope) : undefined,
      prefix: name.replace(/ /g, '_').startsWith(text)
    }))
    .sort((a, b) => Number(b.prefix) - Number(a.prefix) || (b.count ?? 0) - (a.count ?? 0) || a.name.localeCompare(b.name))
    .slice(0, 20)
    .map(({ prefix: _, ...tag }) => tag)
}

export interface PastSearch { terms: string[]; scope: string; when: string }

export const history: PastSearch[] = [
  { terms: ['frieren', 'outdoors'], scope: 'favorites', when: 'Today' },
  { terms: ['blue archive', '-gun'], scope: 'danbooru', when: 'Today' },
  { terms: ['maomao (kusuriya no hitorigoto)'], scope: 'all', when: 'Yesterday' },
  { terms: ['xyyy'], scope: 'favorites', when: 'Yesterday' },
  { terms: ['illyasviel von einzbern', 'miyu edelfelt'], scope: 'yandere', when: 'Monday' },
  { terms: ['night', 'sky', 'cloud'], scope: 'konachan', when: 'Monday' },
  { terms: ['anis (nikke)', '-hat'], scope: 'danbooru', when: 'Last week' },
  { terms: ['fern (sousou no frieren)', 'smile'], scope: 'album-1', when: 'Last week' }
]

/** 1234 as 1.2k and 9100000 as 9.1M, as boards print them. */
export function shortCount(count: number) {
  if (count >= 1_000_000) return (count / 1_000_000).toFixed(count >= 10_000_000 ? 0 : 1).replace(/\.0$/, '') + 'M'
  if (count >= 1000) return (count / 1000).toFixed(count >= 10_000 ? 0 : 1).replace(/\.0$/, '') + 'k'
  return String(count)
}

// Criteria beyond tags, rating and order: each a form for one of the board's
// metatags. A scope offers only what it can search; your own posts offer
// what Tanaka knows about them (their board, when you saved them).

export type CriterionId = 'width' | 'height' | 'ratio' | 'score' | 'favcount' | 'filetype' | 'date' | 'saved' | 'board'

export interface CriterionDef {
  id: CriterionId
  label: string
  group: string
  editor: 'min' | 'choice'
  unit?: string
  choices?: { value: string; label: string }[]
  /** Several choices at once (any of them matches). */
  multiple?: boolean
}

export interface Criterion { id: CriterionId; value: string[] }

export const criterionDefs: CriterionDef[] = [
  { id: 'width', label: 'Width', group: 'Size', editor: 'min', unit: 'px' },
  { id: 'height', label: 'Height', group: 'Size', editor: 'min', unit: 'px' },
  { id: 'ratio', label: 'Shape', group: 'Size', editor: 'choice', choices: [{ value: 'landscape', label: 'Landscape' }, { value: 'portrait', label: 'Portrait' }, { value: 'square', label: 'Square' }] },
  { id: 'score', label: 'Score', group: 'Popularity', editor: 'min' },
  { id: 'favcount', label: 'Favorites', group: 'Popularity', editor: 'min' },
  { id: 'filetype', label: 'File type', group: 'File', editor: 'choice', multiple: true, choices: ['jpg', 'png', 'gif', 'webm', 'mp4'].map((value) => ({ value, label: value })) },
  { id: 'date', label: 'Posted', group: 'Time', editor: 'choice', choices: [{ value: '7', label: 'This week' }, { value: '30', label: 'This month' }, { value: '365', label: 'This year' }] },
  { id: 'saved', label: 'Saved', group: 'Time', editor: 'choice', choices: [{ value: '7', label: 'This week' }, { value: '30', label: 'This month' }, { value: '365', label: 'This year' }] },
  { id: 'board', label: 'From', group: 'Source', editor: 'choice', multiple: true, choices: [{ value: 'danbooru', label: 'Danbooru' }, { value: 'konachan', label: 'Konachan.net' }, { value: 'yandere', label: 'yande.re' }] }
]

const offered: Record<string, CriterionId[]> = {
  danbooru: ['width', 'height', 'ratio', 'score', 'favcount', 'filetype', 'date'],
  konachan: ['width', 'height', 'score', 'date'],
  yandere: ['width', 'height', 'score', 'filetype', 'date'],
  all: ['width', 'height', 'score', 'date']
}

/** The criteria a scope can search. */
export function criteriaFor(scope: Scope) {
  const ids = offered[scope.id] ?? ['board', 'saved']
  return criterionDefs.filter((def) => ids.includes(def.id))
}

export const criterionDef = (id: CriterionId) => criterionDefs.find((def) => def.id === id)!

/** Whether a criterion holds a value, so it narrows the search. */
export const isSet = (criterion: Criterion) => criterion.value.some((value) => value.trim() !== '')

/** One line for a criterion: "Width ≥ 1920 px", "File type png or jpg". */
export function criterionSummary(criterion: Criterion) {
  const def = criterionDef(criterion.id)
  if (def.editor === 'min') return `${def.label} ≥ ${criterion.value[0]}${def.unit ? ' ' + def.unit : ''}`
  const labels = criterion.value.map((value) => def.choices?.find((choice) => choice.value === value)?.label ?? value)
  return `${def.label} ${labels.join(' or ')}`
}

export function matchesCriteria(post: FakePost, criteria: Criterion[]) {
  return criteria.filter(isSet).every(({ id, value }) => {
    const min = Number(value[0])
    switch (id) {
      case 'width': return post.width >= min
      case 'height': return post.height >= min
      case 'score': return post.score >= min
      case 'favcount': return post.favorites >= min
      case 'ratio': return value.includes(post.width > post.height * 1.05 ? 'landscape' : post.height > post.width * 1.05 ? 'portrait' : 'square')
      case 'filetype': return value.includes(post.filetype)
      case 'date': return post.posted <= min
      case 'saved': return post.saved <= min
      case 'board': return value.includes(post.board)
    }
  })
}

const sortTags: Record<string, string> = { score: 'score', favcount: 'favorites', random: 'random', id: 'saved', id_desc: 'saved' }

/**
 * A metatag typed into the field, read as a criterion or an order:
 * width:>=1920, width:1920, score:>50, filetype:png,jpg, age:<1w, order:score.
 * Anything else stays a tag.
 */
export function readMetatag(text: string, scope: Scope): { criterion?: Criterion; sort?: string; label: string } | undefined {
  const match = /^(\w+):(.+)$/.exec(text.trim().toLowerCase())
  if (!match) return
  const [, key, raw] = match
  if (key === 'order') {
    const sort = sortTags[raw]
    return sort && scope.kind === 'board' ? { sort, label: `Sort by ${raw}` } : undefined
  }
  const ids = criteriaFor(scope).map((def) => def.id)
  const number = /^(?:>=|>)?(\d+)$/.exec(raw)
  let criterion: Criterion | undefined
  if ((key === 'width' || key === 'height' || key === 'score' || key === 'favcount') && number) {
    criterion = { id: key, value: [String(Number(number[1]) + (raw.startsWith('>') && !raw.startsWith('>=') ? 1 : 0))] }
  } else if (key === 'filetype') {
    criterion = { id: 'filetype', value: raw.split(',').filter(Boolean) }
  } else if (key === 'age') {
    const days = { '1d': '7', '1w': '7', '1mo': '30', '1y': '365' }[raw.replace(/^</, '')]
    if (days) criterion = { id: 'date', value: [days] }
  }
  if (!criterion || !ids.includes(criterion.id)) return
  return { criterion, label: criterionSummary(criterion) }
}
