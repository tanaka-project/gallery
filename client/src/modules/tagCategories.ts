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
