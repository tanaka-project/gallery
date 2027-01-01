import { computed } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { tagCategories } from '@/modules/tagCategories'

/**
 * The blocks of the post page's information column, in the order they are
 * saved. `actions` holds the size line, the original file link and the big
 * buttons; `navigation` the steps through the list the post was opened from
 * and through its pools; `information` the artist's commentary, the board, the
 * status card and the facts.
 */
export type InfoBlockId = 'actions' | 'navigation' | 'information' | 'relations' | 'tags'

export interface InfoBlock {
  id: InfoBlockId
  visible: boolean
}

export const defaultInfoBlocks: readonly InfoBlock[] = [
  { id: 'actions', visible: true },
  { id: 'navigation', visible: true },
  { id: 'information', visible: true },
  { id: 'relations', visible: true },
  { id: 'tags', visible: true }
]

/** Where the information column sits: beside the stage, or under it as on a phone. */
export type InfoSide = 'left' | 'right' | 'below'
/** `auto` zooms with the plain wheel where the stage stays in place and scrolls elsewhere. */
export type WheelZoom = 'auto' | 'on' | 'off'

/** Facts: a pill that opens a card, or the card always open under the board line. */
export type FactsMode = 'collapsed' | 'always'
/** Related posts: the diagram, or two short rows as on Danbooru. */
export type RelationsMode = 'graph' | 'compact'

export const infoWidth = { min: 18, max: 40, default: 24 } as const

interface PostViewerConfig {
  version: 1
  blocks: InfoBlock[]
  side: InfoSide
  /** Width of the side column, in rem. */
  width: number
  wheelZoom: WheelZoom
  options: { factsMode?: FactsMode; commentaryOriginal?: boolean; commentaryOpen?: boolean; relationsMode?: RelationsMode; tagOrder?: string[]; tagTools?: boolean; actions?: ActionItem[]; zoomDial?: boolean; notesVisible?: boolean; originalFirst?: boolean; stageGlow?: boolean | number; swipeNavigation?: boolean }
}

const config = useLocalStorage<PostViewerConfig>('tanaka-post-viewer', {
  version: 1,
  blocks: defaultInfoBlocks.map((block) => ({ ...block })),
  side: 'right',
  width: infoWidth.default,
  wheelZoom: 'auto',
  options: {}
}, { mergeDefaults: true })

export const infoSide = computed<InfoSide>({
  get: () => (['left', 'right', 'below'] as const).find((side) => side === config.value.side) ?? 'right',
  set: (side) => { config.value.side = side }
})

export function clampInfoWidth(rem: number) {
  return Number.isFinite(rem) ? Math.min(infoWidth.max, Math.max(infoWidth.min, rem)) : infoWidth.default
}

export const infoColumnWidth = computed<number>({
  get: () => clampInfoWidth(config.value.width),
  set: (rem) => { config.value.width = clampInfoWidth(rem) }
})

export const wheelZoom = computed<WheelZoom>({
  get: () => (['auto', 'on', 'off'] as const).find((mode) => mode === config.value.wheelZoom) ?? 'auto',
  set: (mode) => { config.value.wheelZoom = mode }
})

/**
 * Saved blocks merged with the known ones: a block that no longer exists is
 * dropped, a new one is inserted after its default predecessor, so a saved order never hides a block that
 * was added later.
 */
export function mergeInfoBlocks(saved: unknown): InfoBlock[] {
  const known = new Map(defaultInfoBlocks.map((block) => [block.id, block]))
  const result: InfoBlock[] = []
  if (Array.isArray(saved)) {
    for (const item of saved) {
      const id = item?.id as InfoBlockId
      if (!known.has(id) || result.some((block) => block.id === id)) continue
      result.push({ id, visible: item.visible !== false })
    }
  }
  // A block the saved list lacks goes right after the one before it in the
  // default order, so a new block lands where it belongs, not at the end.
  defaultInfoBlocks.forEach((block, index) => {
    if (result.some((item) => item.id === block.id)) return
    const before = defaultInfoBlocks.slice(0, index).reverse().map((item) => result.findIndex((saved) => saved.id === item.id)).find((at) => at >= 0)
    result.splice(before === undefined ? 0 : before + 1, 0, { ...block })
  })
  return result
}

/** The blocks to draw, in order. */
export const visibleInfoBlocks = computed(() => mergeInfoBlocks(config.value?.blocks).filter((block) => block.visible))

export const factsMode = computed<FactsMode>({
  get: () => config.value.options?.factsMode === 'always' ? 'always' : 'collapsed',
  set: (mode) => { config.value.options = { ...config.value.options, factsMode: mode } }
})

/** The artist's own words first, not the board's translation. */
export const commentaryOriginal = computed<boolean>({
  get: () => config.value.options?.commentaryOriginal === true,
  set: (value) => { config.value.options = { ...config.value.options, commentaryOriginal: value } }
})

/** A long commentary opens in full at once. */
export const commentaryOpen = computed<boolean>({
  get: () => config.value.options?.commentaryOpen === true,
  set: (value) => { config.value.options = { ...config.value.options, commentaryOpen: value } }
})

export const relationsMode = computed<RelationsMode>({
  get: () => config.value.options?.relationsMode === 'compact' ? 'compact' : 'graph',
  set: (mode) => { config.value.options = { ...config.value.options, relationsMode: mode } }
})

/**
 * The saved order of the tag categories merged with the known ones: unknown
 * keys are dropped and a category that is not listed follows in its usual place.
 */
export function mergeTagOrder(saved: unknown): string[] {
  const known: string[] = tagCategories.map((category) => category.key)
  const order = Array.isArray(saved) ? saved.filter((key, index): key is string => known.includes(key) && saved.indexOf(key) === index) : []
  return [...order, ...known.filter((key) => !order.includes(key))]
}

export const tagOrder = computed<string[]>({
  get: () => mergeTagOrder(config.value.options?.tagOrder),
  set: (order) => { config.value.options = { ...config.value.options, tagOrder: mergeTagOrder(order) } }
})

/** The add-to-search and exclude buttons beside each tag. The wiki button stays. */
export const tagSearchTools = computed<boolean>({
  get: () => config.value.options?.tagTools !== false,
  set: (value) => { config.value.options = { ...config.value.options, tagTools: value } }
})

/** The dial that appears over the picture while zooming. */
export const zoomDial = computed<boolean>({
  get: () => config.value.options?.zoomDial !== false,
  set: (value) => { config.value.options = { ...config.value.options, zoomDial: value } }
})

/** Show the original file as soon as the post opens, without the sample first. */
export const originalFirst = computed<boolean>({
  get: () => config.value.options?.originalFirst === true,
  set: (value) => { config.value.options = { ...config.value.options, originalFirst: value } }
})

export const notesVisible = computed<boolean>({
  get: () => config.value.options?.notesVisible === true,
  set: (value) => { config.value.options = { ...config.value.options, notesVisible: value } }
})

// Legacy switches stored true (the original 55% opacity) or false (off).
const clampGlow = (value: number) => Math.min(100, Math.max(0, Math.round(value)))
export const stageGlow = computed<number>({
  get() {
    const saved = config.value.options?.stageGlow
    if (typeof saved === 'number' && Number.isFinite(saved)) return clampGlow(saved)
    return saved === false ? 0 : 55
  },
  set: (value) => { config.value.options = { ...config.value.options, stageGlow: clampGlow(value) } }
})

/** A horizontal swipe on a fully zoomed-out picture steps to the next or previous post of the list. */
export const swipeNavigation = computed<boolean>({
  get: () => config.value.options?.swipeNavigation !== false,
  set: (value) => { config.value.options = { ...config.value.options, swipeNavigation: value } }
})

/**
 * The big buttons of the actions block. Only what has no other place in the
 * page is offered here: the board, the source and the original file have
 * their own links.
 */
export type ActionId = 'share' | 'album' | 'favorite' | 'copy-image' | 'copy-link' | 'find-similar' | 'avatar'

export interface ActionItem {
  id: ActionId
  visible: boolean
}

export const defaultActions: readonly ActionItem[] = [
  { id: 'share', visible: true },
  { id: 'album', visible: true },
  { id: 'favorite', visible: true },
  { id: 'copy-image', visible: false },
  { id: 'copy-link', visible: false },
  { id: 'find-similar', visible: false },
  { id: 'avatar', visible: false }
]

/** Saved actions merged with the known ones, as `mergeInfoBlocks` does for the blocks. */
export function mergeActions(saved: unknown): ActionItem[] {
  const known = new Map(defaultActions.map((action) => [action.id, action]))
  const result: ActionItem[] = []
  if (Array.isArray(saved)) {
    for (const item of saved) {
      const id = item?.id as ActionId
      if (!known.has(id) || result.some((action) => action.id === id)) continue
      result.push({ id, visible: item.visible === undefined ? known.get(id)!.visible : item.visible === true })
    }
  }
  for (const action of defaultActions) {
    if (!result.some((item) => item.id === action.id)) result.push({ ...action })
  }
  return result
}

export const actions = computed<ActionItem[]>({
  get: () => mergeActions(config.value.options?.actions),
  set: (list) => { config.value.options = { ...config.value.options, actions: mergeActions(list) } }
})
/** The ids to draw, in order. */
export const visibleActions = computed(() => actions.value.filter((action) => action.visible).map((action) => action.id))
/** Hidden actions revealed by the low overflow expander below the grid. */
export const hiddenActions = computed(() => actions.value.filter((action) => !action.visible).map((action) => action.id))

/** All blocks in their saved order, hidden ones included (the settings list them). */
export const infoBlocks = computed<InfoBlock[]>({
  get: () => mergeInfoBlocks(config.value.blocks),
  set: (list) => { config.value.blocks = mergeInfoBlocks(list) }
})

/** Wheel and swipe belong to Controls but keep their original storage keys. */
export function resetPostViewer() {
  config.value = {
    version: 1,
    blocks: defaultInfoBlocks.map((block) => ({ ...block })),
    side: 'right',
    width: infoWidth.default,
    wheelZoom: wheelZoom.value,
    options: { swipeNavigation: swipeNavigation.value }
  }
}
