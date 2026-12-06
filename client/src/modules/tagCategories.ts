import { reactive } from 'vue'

// Tag categories in Danbooru's numbering, in the order Tanaka lists them.
// Colours come from the matching .tag-{key} classes in styles/base.css.
export const tagCategories = [
  { id: 1, key: 'artist', label: 'Artists' },
  { id: 3, key: 'copyright', label: 'Copyrights' },
  { id: 4, key: 'character', label: 'Characters' },
  { id: 0, key: 'general', label: 'General' },
  { id: 5, key: 'meta', label: 'Meta' }
] as const

export type TagCategoryKey = typeof tagCategories[number]['key']

// Categories learned from suggestions, so chosen tags keep their colour.
// -1 marks a tag the board could not place, so it is not asked again.
const known = reactive(new Map<string, number>())

export function rememberTagCategory(name: string, category: number) {
  known.set(name, category)
}

export function isTagCategoryKnown(name: string) {
  return known.has(name)
}

export function tagCategoryKey(name: string): TagCategoryKey | undefined {
  const id = known.get(name)
  return tagCategories.find((category) => category.id === id)?.key
}
