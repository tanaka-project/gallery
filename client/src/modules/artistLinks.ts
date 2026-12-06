// An artist's links as the wiki card lists them: the site's name, the
// profile on it, and whether the board still marks it active.

export interface ArtistLink { href: string; site: string; handle: string; active: boolean }

export interface Artist {
  name: string
  otherNames: string[]
  group?: string
  banned: boolean
  links: ArtistLink[]
}

const sites: [RegExp, string][] = [
  [/(^|\.)pixiv\.net$|(^|\.)pixiv\.me$/, 'Pixiv'],
  [/(^|\.)fanbox\.cc$/, 'Fanbox'],
  [/(^|\.)(twitter|x)\.com$/, 'X'],
  [/(^|\.)bsky\.app$/, 'Bluesky'],
  [/(^|\.)skeb\.jp$/, 'Skeb'],
  [/(^|\.)patreon\.com$/, 'Patreon'],
  [/(^|\.)fantia\.jp$/, 'Fantia'],
  [/(^|\.)ci-en\.(net|dlsite\.com)$/, 'Ci-en'],
  [/(^|\.)booth\.pm$/, 'Booth'],
  [/(^|\.)gumroad\.com$/, 'Gumroad'],
  [/(^|\.)ko-fi\.com$/, 'Ko-fi'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)threads\.(net|com)$/, 'Threads'],
  [/(^|\.)tumblr\.com$/, 'Tumblr'],
  [/(^|\.)deviantart\.com$/, 'DeviantArt'],
  [/(^|\.)artstation\.com$/, 'ArtStation'],
  [/(^|\.)newgrounds\.com$/, 'Newgrounds'],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, 'YouTube'],
  [/(^|\.)tiktok\.com$/, 'TikTok'],
  [/(^|\.)twitch\.tv$/, 'Twitch'],
  [/(^|\.)nicovideo\.jp$|(^|\.)nico\.ms$/, 'Niconico'],
  [/(^|\.)weibo\.(com|cn)$/, 'Weibo'],
  [/(^|\.)lofter\.com$/, 'Lofter'],
  [/(^|\.)bilibili\.com$/, 'Bilibili'],
  [/(^|\.)misskey\.io$/, 'Misskey'],
  [/(^|\.)linktr\.ee$/, 'Linktree'],
  [/(^|\.)lit\.link$/, 'lit.link'],
  [/(^|\.)potofu\.me$/, 'Potofu'],
  [/(^|\.)tinami\.com$/, 'Tinami'],
  [/(^|\.)nijie\.info$/, 'Nijie'],
  [/(^|\.)myanimelist\.net$/, 'MyAnimeList'],
  [/(^|\.)anidb\.net$/, 'AniDB'],
  [/(^|\.)vndb\.org$/, 'VNDB'],
  [/(^|\.)wikipedia\.org$/, 'Wikipedia'],
  [/(^|\.)github\.com$/, 'GitHub']
]

/** Profile paths as people write them: @name for handles, the number for numbered profiles. */
function profile(site: string, path: string) {
  const id = /^(?:i\/user|users?|member\.php\?id=|creator|fanbox\/creator|people)\/(\d+)$/.exec(path)?.[1]
  if (id) return `#${id}`
  if (['X', 'Bluesky', 'Skeb', 'Misskey', 'Threads', 'Instagram', 'TikTok', 'Twitch', 'Ko-fi', 'Gumroad', 'Patreon', 'Linktree', 'lit.link'].includes(site) && /^[^/]+$/.test(path)) {
    return '@' + path.replace(/^@/, '').replace(/^profile\//, '')
  }
  const stacc = /^(stacc|@)\/?([^/]+)$/.exec(path) ?? /^(sketch )@([^/]+)$/.exec(path)
  if (stacc) return (stacc[1] === 'sketch ' ? 'Sketch ' : '') + '@' + stacc[2]
  if (site === 'Bluesky') return '@' + path.replace(/^profile\//, '')
  return path
}

function describe(href: string, active: boolean): ArtistLink | undefined {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return
  const host = url.hostname.replace(/^www\./, '')
  const site = sites.find(([pattern]) => pattern.test(host))?.[1]
  const path = decodeURIComponent(url.pathname).replace(/\/+$/, '')
  // A known site shows the profile part; a homepage shows its address.
  const handle = site
    ? profile(site, (host.split('.').length > 2 && !/^(m|mobile)\./.test(host) ? host.split('.')[0] + ' ' : '') + path.replace(/^\//, ''))
    : host + (path || '')
  return { href: url.href, site: site ?? 'Website', handle: handle.trim(), active }
}

/** Links in order, active first, with twitter.com and x.com copies merged. */
export function artistLinks(rows: { url: string; active: boolean }[]): ArtistLink[] {
  const seen = new Set<string>()
  const links: ArtistLink[] = []
  for (const row of [...rows].sort((a, b) => Number(b.active) - Number(a.active))) {
    const link = describe(row.url, row.active)
    if (!link) continue
    const key = (link.site + ' ' + link.handle).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    links.push(link)
  }
  return links
}
