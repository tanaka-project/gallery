import type { BoardFamily } from '@/modules/boards'
import { metatagName } from '@/modules/searchQuery'

// The search panel's criteria and sort: forms for a board's metatags. A
// search keeps them in its tags (width:>=1920, order:score), so a link or a
// pin carries them like any tag; the panel shows them apart from the tags.
// Checked live on Danbooru software (Testbooru) and Moebooru (Konachan),
// 2026-12-17: Moebooru has no filetype:, age: or a favorite count order.

export type CriterionId = 'width' | 'height' | 'ratio' | 'score' | 'favcount' | 'filetype' | 'age' | 'board'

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
  { id: 'ratio', label: 'Shape', group: 'Size', editor: 'choice', choices: [{ value: '>1', label: 'Landscape' }, { value: '<1', label: 'Portrait' }, { value: '1', label: 'Square' }] },
  { id: 'score', label: 'Score', group: 'Popularity', editor: 'min' },
  { id: 'favcount', label: 'Favorites', group: 'Popularity', editor: 'min' },
  { id: 'filetype', label: 'File type', group: 'File', editor: 'choice', multiple: true, choices: ['jpg', 'png', 'gif', 'webm', 'mp4'].map((value) => ({ value, label: value })) },
  { id: 'age', label: 'Posted', group: 'Time', editor: 'choice', choices: [{ value: '<1w', label: 'This week' }, { value: '<1mo', label: 'This month' }, { value: '<1y', label: 'This year' }] },
  { id: 'board', label: 'From', group: 'Source', editor: 'choice', multiple: true }
]

export const criterionDef = (id: CriterionId) => criterionDefs.find((def) => def.id === id)!

/** What a scope can search: a board family, All boards, Favorites, an album or Feed. */
export type ScopeKind = BoardFamily | 'all' | 'favorites' | 'album' | 'feed'
/** The saved posts' scopes, which Tanaka searches itself. */
export type SavedKind = 'favorites' | 'album'
export const isSavedKind = (kind: ScopeKind): kind is SavedKind => kind === 'favorites' || kind === 'album'

const offered: Record<ScopeKind, CriterionId[]> = {
  danbooru2: ['width', 'height', 'ratio', 'score', 'favcount', 'filetype', 'age'],
  moebooru: ['width', 'height', 'ratio', 'score'],
  all: ['width', 'height', 'ratio', 'score'],
  favorites: ['board'],
  album: ['board'],
  feed: []
}

export function criteriaFor(kind: ScopeKind) {
  return criterionDefs.filter((def) => offered[kind].includes(def.id))
}

/** Board orders as order: values; newest is no order at all. */
const sorts: Record<Exclude<ScopeKind, SavedKind | 'feed'>, { value: string; label: string }[]> = {
  danbooru2: [{ value: '', label: 'Newest' }, { value: 'id', label: 'Oldest' }, { value: 'score', label: 'Score' }, { value: 'favcount', label: 'Favorites' }, { value: 'random', label: 'Random' }],
  moebooru: [{ value: '', label: 'Newest' }, { value: 'id', label: 'Oldest' }, { value: 'score', label: 'Score' }, { value: 'random', label: 'Random' }],
  all: [{ value: '', label: 'Newest' }, { value: 'id', label: 'Oldest' }, { value: 'score', label: 'Score' }]
}

export function boardSorts(kind: Exclude<ScopeKind, SavedKind | 'feed'>) {
  return sorts[kind]
}

/** Whether a criterion holds a value, so it narrows the search. */
export const isSet = (criterion: Criterion) => criterion.value.some((value) => value.trim() !== '')

/** The metatag a set criterion searches by, as the board reads it. */
export function criterionTerm({ id, value }: Criterion) {
  if (!isSet({ id, value }) || id === 'board') return
  const def = criterionDef(id)
  if (def.editor === 'min') {
    const number = Number(value[0])
    return Number.isSafeInteger(number) && number >= 0 ? `${id}:>=${number}` : undefined
  }
  return `${id}:${value.filter(Boolean).join(',')}`
}

/**
 * A term read as a criterion or an order, when the panel has a form for it:
 * width:>=1920, width:>1919, score:>=50, ratio:>1, filetype:png,jpg,
 * age:<1w, order:score. Anything else (pool:12, width:100..200) stays a tag.
 */
export function readTerm(term: string, kind: ScopeKind): { criterion?: Criterion; order?: string } | undefined {
  if (term.startsWith('-')) return
  const name = metatagName(term)
  if (!name) return
  const raw = term.slice(term.indexOf(':') + 1).toLowerCase()
  if (name === 'order') {
    return !isSavedKind(kind) && kind !== 'feed' && sorts[kind].some((option) => option.value === raw && raw) ? { order: raw } : undefined
  }
  if (!offered[kind].includes(name as CriterionId)) return
  const def = criterionDef(name as CriterionId)
  if (def.editor === 'min') {
    const match = /^(>=|>)(\d+)$/.exec(raw)
    if (!match) return
    return { criterion: { id: def.id, value: [String(Number(match[2]) + (match[1] === '>' ? 1 : 0))] } }
  }
  const values = def.multiple ? raw.split(',').filter(Boolean) : [raw]
  if (def.choices && !values.every((value) => def.choices!.some((choice) => choice.value === value))) return
  return { criterion: { id: def.id, value: values } }
}

/** A search's terms split into the tags, the criteria and the order the panel shows. */
export function splitTerms(terms: string[], kind: ScopeKind) {
  const tags: string[] = []
  const criteria: Criterion[] = []
  let order = ''
  for (const term of terms) {
    const read = readTerm(term, kind)
    if (read?.order && !order) order = read.order
    else if (read?.criterion && !criteria.some((item) => item.id === read.criterion!.id)) criteria.push(read.criterion)
    else tags.push(term)
  }
  return { tags, criteria, order }
}

/** The terms of a search from the panel's tags, criteria and order. */
export function joinTerms(tags: string[], criteria: Criterion[], order: string) {
  return [
    ...tags,
    ...criteria.map(criterionTerm).filter((term): term is string => Boolean(term)),
    ...(order ? [`order:${order}`] : [])
  ]
}

/** One line for a criterion: "Width ≥ 1920 px", "File type png or jpg". */
export function criterionSummary(criterion: Criterion, choiceLabel?: (value: string) => string) {
  const def = criterionDef(criterion.id)
  if (def.editor === 'min') return `${def.label} ≥ ${criterion.value[0]}${def.unit ? ' ' + def.unit : ''}`
  const labels = criterion.value.map((value) => choiceLabel?.(value) ?? def.choices?.find((choice) => choice.value === value)?.label ?? value)
  return `${def.label} ${labels.join(' or ')}`
}
