import { computed } from 'vue'
import { useLocalStorage } from '@vueuse/core'

/**
 * The blocks of the post page's information column, in the order they are
 * saved. `actions` holds the size line, the original file link and the big
 * buttons; `information` the artist's commentary, the board, the status card
 * and the facts.
 */
export type InfoBlockId = 'actions' | 'information' | 'relations' | 'tags'

export interface InfoBlock {
  id: InfoBlockId
  visible: boolean
}

export const defaultInfoBlocks: readonly InfoBlock[] = [
  { id: 'actions', visible: true },
  { id: 'information', visible: true },
  { id: 'relations', visible: true },
  { id: 'tags', visible: true }
]

interface PostViewerConfig {
  version: 1
  blocks: InfoBlock[]
}

const config = useLocalStorage<PostViewerConfig>('tanaka-post-viewer', { version: 1, blocks: defaultInfoBlocks.map((block) => ({ ...block })) })

/**
 * Saved blocks merged with the known ones: a block that no longer exists is
 * dropped, a new one is appended, so a saved order never hides a block that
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
  for (const block of defaultInfoBlocks) {
    if (!result.some((item) => item.id === block.id)) result.push({ ...block })
  }
  return result
}

/** The blocks to draw, in order. */
export const visibleInfoBlocks = computed(() => mergeInfoBlocks(config.value?.blocks).filter((block) => block.visible))
