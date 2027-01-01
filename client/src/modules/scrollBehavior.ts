export interface ScrollRoute {
  name?: string | symbol | null
  hash: string
  query: Record<string, unknown>
}

export interface ScrollPosition {
  top?: number
  left?: number
  el?: Element | string
}

export interface ScrollEnv {
  scrollY: number
  findAnchor: (id: string) => Element | null
}

/**
 * Decides where the viewport should scroll after a route change.
 *
 * Pages without a target anchor start at the top. Back/Forward restores the
 * browser's saved position, grids keep their scroll across pagination or
 * kept-alive tabs, and in-page anchors or deep setting links keep their target.
 */
export function resolveScrollPosition(
  to: ScrollRoute,
  from: ScrollRoute,
  savedPosition: ScrollPosition | null,
  env: ScrollEnv
): ScrollPosition | false {
  if (savedPosition) return savedPosition
  if (to.name === 'posts' && from.name === 'posts' &&
      ['board', 'tags', 'rating'].every((key) => to.query[key] === from.query[key])) {
    return false
  }
  if (to.name === 'post' && from.name === 'post' && env.scrollY <= 1) {
    return false
  }
  if (to.name === 'recents') {
    return false
  }
  if (to.hash) {
    // Deep links to a specific setting (#section/panel/setting) scroll themselves in settingRow.vue.
    if (to.name === 'profile/preference' && to.hash.split('/').length >= 3) {
      return false
    }
    let id = to.hash.slice(1)
    try { id = decodeURIComponent(id) } catch { /* keep raw id */ }
    const target = id ? env.findAnchor(id) : null
    if (target) return { el: target }
  }
  // Help and Preferences smooth-scroll to top themselves when switching sections.
  if ((to.name === 'help' || to.name === 'profile/preference') && from.name === to.name) {
    return false
  }
  return { top: 0 }
}
