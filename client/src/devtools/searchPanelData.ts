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
    return {
      id: 1000 + index,
      tags: [...tags],
      hue: (item.hue + Math.floor(next() * 40) - 20 + 360) % 360,
      rating: pick(next, ratings),
      saved: index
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
