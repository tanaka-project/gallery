export function boardBase(input: string) {
  try {
    const url = new URL(input.trim())
    if ((url.protocol === 'https:' || url.protocol === 'http:') &&
        !url.username && !url.password && !url.search && !url.hash && !url.pathname.includes('~')) {
      return url.origin + url.pathname.replace(/\/+$/, '')
    }
  } catch {
    // Only absolute board URLs are supported.
  }
}

// Only interpret page links at entry time. Stored board paths are literal.
const danbooruPage = /\/(?:posts|pools|artists|tags|wiki_pages|users|favorites|post_versions|media_assets)(?:\.(?:json|xml))?(?:\/[^/]+(?:\/(?:edit|show))?)?\/?$/
const moebooruPage = /\/(?:post|pool|artist|tag|wiki|user)\/(?:show|index|list|browse|view|popular_recent|popular_by_day|popular_by_week|popular_by_month)(?:\.(?:json|xml))?(?:\/.*)?$/

export function boardAddress(input: string) {
  const value = input.trim()
  const explicit = /^https?:\/\//i.test(value)
  if (!explicit && /^[a-z][a-z0-9+.-]*:(?!\d+(?:[/?#]|$))/i.test(value)) return
  const address = explicit ? value : 'https://' + value.replace(/^\/\//, '')
  if (!/^https?:\/\/[^/]/i.test(address) || /[\\\r\n\t]/.test(address)) return
  try {
    const url = new URL(address)
    if (url.username || url.password) return
    const page = moebooruPage.exec(url.pathname) ?? danbooruPage.exec(url.pathname)
    const path = page ? url.pathname.slice(0, page.index) : url.pathname
    return boardBase(url.origin + path)
  } catch {
    return
  }
}
