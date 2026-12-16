// A small reader for the wiki markup of Danbooru (DText) and Moebooru, which
// share most of it. It builds a tree that components/dtext.vue renders as Vue
// nodes, so board text never reaches the page as HTML. Anything it does not
// know stays as plain text.

type Family = 'danbooru2' | 'moebooru' | undefined

export type Inline =
  | string
  | { kind: 'b' | 'i' | 'u' | 's' | 'tn'; children: Inline[] }
  /** Moebooru's [spoiler=label] shows the label until the text is revealed. */
  | { kind: 'spoiler'; label?: string; children: Inline[] }
  | { kind: 'wiki'; title: string; label: string }
  | { kind: 'search'; tags: string; label: string }
  | { kind: 'link'; href: string; label: Inline[] }
  | { kind: 'pool'; id: number; label: Inline[] }
  | { kind: 'post'; id: number }
  /** "!post #id" or "!asset #id": an example picture. Assets are files
      uploaded without a post, so they have no rating. */
  | { kind: 'embed'; id: number; asset: boolean }
  | { kind: 'asset'; id: number }
  | { kind: 'br' }

export interface TableCell {
  header: boolean
  colspan?: number
  rowspan?: number
  children: Inline[]
}

export type Block =
  | { kind: 'p'; children: Inline[] }
  | { kind: 'h'; level: number; children: Inline[] }
  | { kind: 'list'; items: { depth: number; children: Inline[] }[] }
  | { kind: 'quote'; children: Block[] }
  | { kind: 'expand'; title: string; children: Block[] }
  | { kind: 'code'; text: string }
  | { kind: 'hr' }
  /** "!post #id: caption" on a line of its own. */
  | { kind: 'figure'; id: number; asset: boolean; caption: Inline[] }
  | { kind: 'table'; head: TableCell[][]; body: TableCell[][] }

interface Context {
  base: string
  family: Family
  tables: Extract<Block, { kind: 'table' }>[]
}

/** Only web links survive; board-relative paths resolve against the board.
    Moebooru wikis write "ttp://" to dodge link filters. */
export function safeHref(value: string, base: string) {
  try {
    const url = new URL(value.replace(/^ttps?:\/\//i, (scheme) => `h${scheme}`), base ? base + '/' : undefined)
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href
  } catch {
    // Not a link.
  }
}

const formats = ['b', 'i', 'u', 's', 'spoiler', 'tn'] as const
type Format = typeof formats[number]

// Where "thing #id" points. Danbooru's own pages; Moebooru has far fewer.
const danbooruPaths: Record<string, string> = {
  appeal: '/post_appeals/', flag: '/post_flags/', note: '/notes/', forum: '/forum_posts/',
  topic: '/forum_topics/', comment: '/comments/', pool: '/pools/', user: '/users/',
  artist: '/artists/', ban: '/bans/', bur: '/bulk_update_requests/', alias: '/tag_aliases/',
  implication: '/tag_implications/', favgroup: '/favorite_groups/', 'mod action': '/mod_actions/',
  modreport: '/moderation_reports/', feedback: '/user_feedbacks/', wiki: '/wiki_pages/'
}
const moebooruPaths: Record<string, string> = {
  forum: '/forum/show/', comment: '/comment/show/', pool: '/pool/show/', artist: '/artist/show/', user: '/user/show/'
}
// Other sites Danbooru links to by number.
const outside: Record<string, string> = {
  issue: 'https://github.com/danbooru/danbooru/issues/',
  pull: 'https://github.com/danbooru/danbooru/pull/',
  commit: 'https://github.com/danbooru/danbooru/commit/',
  artstation: 'https://www.artstation.com/artwork/',
  deviantart: 'https://www.deviantart.com/deviation/',
  nijie: 'https://nijie.info/view.php?id=',
  pawoo: 'https://pawoo.net/web/statuses/',
  pixiv: 'https://www.pixiv.net/artworks/',
  seiga: 'https://seiga.nicovideo.jp/seiga/im',
  twitter: 'https://twitter.com/i/web/status/',
  yandere: 'https://yande.re/post/show/',
  sankaku: 'https://chan.sankakucomplex.com/post/show/',
  gelbooru: 'https://gelbooru.com/index.php?page=post&s=view&id='
}
const requestPaths: Record<string, [string, string]> = {
  ta: ['alias', '/tag_aliases/'], ti: ['implication', '/tag_implications/'], bur: ['BUR', '/bulk_update_requests/']
}
const refTypes = [
  'post', 'asset', 'media asset', 'mod action', 'modreport', ...Object.keys(danbooruPaths), ...Object.keys(moebooruPaths),
  ...Object.keys(outside).filter((type) => type !== 'artstation')
].filter((type, index, all) => all.indexOf(type) === index).sort((a, b) => b.length - a.length)

// One alternation, tried left to right at each position.
const inlinePattern = new RegExp([
  /\[\[(?<wt>[^\]|]+?)(?:\|(?<wl>[^\]]*))?\]\]/.source, // [[title|label]]
  /\{\{(?<qt>[^}|]+?)(?:\|(?<ql>[^}]*))?\}\}/.source, // {{tags|label}}
  /"(?<al>[^"\n]+)":#[^\s<>"]*/.source, // "label":#anchor, a jump we do not make
  /"(?<tbl>[^"\n]+)":\[(?<tbu>[^\]\s]+)\]/.source, // "label":[url]
  /"(?<tl>[^"\n]+)":(?<tu>(?:h?ttps?:\/\/|\/)[^\s<>"]*[^\s<>".,;:!?)\]])/.source, // "label":url
  /<<(?<mu>h?ttps?:\/\/[^|>\s]+?)(?:\|(?<ml>[^>\n]+?))?>>/.source, // Moebooru <<url|label>>
  /\[url\s*=\s*["']?(?<bu>[^\]\s"']+)["']?\s*\](?<bl>[\s\S]*?)\[\/url\]/.source, // [url=x]label[/url]
  /\[url\]\s*(?<bu2>[^[\s]+?)\s*\[\/url\]/.source, // [url]x[/url]
  /<a\s+href=["'](?<hu>[^"']+)["'][^>]*>(?<hl>[\s\S]*?)<\/a>/.source, // <a href="x">label</a>
  /\[(?<xu>h?ttps?:\/\/[^\]\s]+)\]\((?<xl>[^)\n]+)\)/.source, // [url](label)
  /\[(?<dl>[^[\]\n]+)\]\((?<du>(?:h?ttps?:\/\/|\/)[^\s)]+)\)/.source, // [label](url)
  /<(?<au>h?ttps?:\/\/[^>\s]+)>/.source, // <url>
  /(?<![\w])(?<bare>h?ttps?:\/\/[^\s<>"[\]]*[^\s<>"[\].,;:!?)])/.source, // bare url
  new RegExp(`(?<![\\w])(?<bang>!?)(?<rt>${refTypes.join('|')}) #(?<rid>\\d+)`).source, // post #1, pool #2
  /(?<![\w])artstation #(?<aid>[A-Za-z0-9]+)/.source,
  /\[(?<tq>ta|ti|bur):(?<tqid>\d+)\]/.source, // [ta:1]
  /<@(?<mn2>[^\s>]+)>/.source, // <@name>
  /(?<![^\s(){}[\]"/\\])@(?<mn>[^\s@<>()[\]{}"',;:*]+)/.source, // @name
  /\[(?<fc>\/?)(?<ft>b|i|u|s|tn|spoilers?)\]/.source,
  /\[spoilers?\s*=\s*(?<spl>[^\]\n]+)\]/.source, // [spoiler=label]
  /\[br\]/.source,
  /\[nodtext\](?<nd>[\s\S]*?)\[\/nodtext\]/.source
].join('|'), 'gi')

/** "kei (keigarou)" → "kei": Danbooru's [[title|]] shorthand drops the qualifier. */
function pipeLabel(title: string) {
  return title.replace(/\s*\([^)]*\)\s*$/, '').replaceAll('_', ' ')
}

export function parseInline(text: string, base: string, family?: Family): Inline[] {
  return inlines(text, { base, family, tables: [] })
}

function inlines(text: string, ctx: Context): Inline[] {
  const { base, family } = ctx
  const root: Inline[] = []
  const stack: { format: Format; children: Inline[]; open: string; label?: string }[] = []
  const out = () => stack.at(-1)?.children ?? root
  const push = (node: Inline) => {
    const list = out()
    if (typeof node === 'string' && typeof list.at(-1) === 'string') list[list.length - 1] += node
    else if (node !== '') list.push(node)
  }
  const pushText = (value: string) => {
    value.split('\n').forEach((line, index) => {
      if (index) push({ kind: 'br' })
      push(line)
    })
  }
  const link = (value: string, label: Inline[] | string) => {
    const href = safeHref(value, base)
    if (href) {
      const content = typeof label === 'string' ? [label] : label
      // Numbered references and explicit links share this path. IDs are
      // board-local, so keep external URLs and more specific subpages intact.
      const path = family === 'moebooru' ? moebooruPaths.pool : danbooruPaths.pool
      const prefix = base + path
      const id = base && href.startsWith(prefix) ? /^([1-9]\d*)\/?$/.exec(href.slice(prefix.length))?.[1] : undefined
      if (id && Number.isSafeInteger(Number(id))) push({ kind: 'pool', id: Number(id), label: content })
      else push({ kind: 'link', href, label: content })
    } else if (typeof label === 'string') pushText(label)
    else label.forEach(push)
  }

  let at = 0
  for (const match of text.matchAll(inlinePattern)) {
    pushText(text.slice(at, match.index))
    at = match.index + match[0].length
    const g = match.groups!
    if (g.al !== undefined) {
      inlines(g.al, ctx).forEach(push)
    } else if (g.wt !== undefined && !g.wt.split('#')[0].trim()) {
      // [[#anchor|label]] points into the same page.
      if (g.wl?.trim()) push(g.wl.trim())
    } else if (g.wt !== undefined) {
      const title = g.wt.split('#')[0].trim()
      const label = g.wl === undefined ? g.wt.trim() : g.wl.trim() || pipeLabel(title)
      push({ kind: 'wiki', title, label })
    } else if (g.qt !== undefined) {
      push({ kind: 'search', tags: g.qt.trim(), label: (g.ql ?? g.qt).trim() })
    } else if (g.tbu !== undefined) {
      link(g.tbu, parseLabel(g.tbl, ctx))
    } else if (g.tu !== undefined) {
      link(g.tu, parseLabel(g.tl, ctx))
    } else if (g.mu !== undefined) {
      link(g.mu, g.ml?.trim() || g.mu)
    } else if (g.bu !== undefined) {
      link(g.bu, parseLabel(g.bl, ctx))
    } else if (g.bu2 !== undefined) {
      link(g.bu2, g.bu2)
    } else if (g.hu !== undefined) {
      link(g.hu, parseLabel(g.hl, ctx))
    } else if (g.xu !== undefined) {
      link(g.xu, parseLabel(g.xl, ctx))
    } else if (g.du !== undefined) {
      link(g.du, parseLabel(g.dl, ctx))
    } else if (g.au !== undefined) {
      link(g.au, g.au)
    } else if (g.bare !== undefined) {
      link(g.bare, g.bare)
    } else if (g.rt !== undefined) {
      const type = g.rt.toLowerCase()
      const id = g.rid
      const label = `${type} #${id}`
      const asset = type === 'asset' || type === 'media asset'
      if (g.bang) {
        if (type === 'post' || asset) push({ kind: 'embed', id: Number(id), asset })
        else pushText(match[0])
      } else if (type === 'post') push({ kind: 'post', id: Number(id) })
      else if (asset) push({ kind: 'asset', id: Number(id) })
      else if (outside[type]) link(outside[type] + id, label)
      else {
        const path = (family === 'moebooru' ? moebooruPaths : family === 'danbooru2' ? danbooruPaths : {})[type]
        if (path) link(base + path + id, label)
        else pushText(label)
      }
    } else if (g.aid !== undefined) {
      link(outside.artstation + g.aid, match[0])
    } else if (g.tqid !== undefined) {
      const [name, path] = requestPaths[g.tq.toLowerCase()]
      if (family === 'danbooru2') link(base + path + g.tqid, `${name} #${g.tqid}`)
      else pushText(match[0])
    } else if (g.mn2 !== undefined || g.mn !== undefined) {
      const raw = g.mn2 ?? g.mn
      const name = g.mn2 === undefined ? raw.replace(/[.!+\-']+$/, '') : raw
      if (family === 'danbooru2' && name) {
        link(`${base}/users?name=${encodeURIComponent(name)}`, '@' + name)
        pushText(raw.slice(name.length))
      } else pushText(match[0])
    } else if (g.ft !== undefined) {
      const format = g.ft.toLowerCase().replace(/^spoilers$/, 'spoiler') as Format
      if (!g.fc) {
        stack.push({ format, children: [], open: match[0] })
      } else {
        const index = stack.map((frame) => frame.format).lastIndexOf(format)
        if (index === -1) {
          pushText(match[0])
        } else {
          // Close everything opened inside it as well.
          while (stack.length > index) {
            const frame = stack.pop()!
            push(frame.format === 'spoiler'
              ? { kind: 'spoiler', label: frame.label, children: frame.children }
              : { kind: frame.format, children: frame.children })
          }
        }
      }
    } else if (g.spl !== undefined) {
      stack.push({ format: 'spoiler', children: [], open: match[0], label: g.spl.trim() })
    } else if (g.nd !== undefined) {
      pushText(g.nd)
    } else {
      push({ kind: 'br' })
    }
  }
  pushText(text.slice(at))
  // Unclosed tags read as the text they were.
  while (stack.length) {
    const frame = stack.pop()!
    push(frame.open)
    for (const node of frame.children) push(node)
  }
  return root
}

/** A link's label may carry markup of its own; a plain one stays a string. */
function parseLabel(label: string, ctx: Context) {
  return inlines(label, ctx)
}

// Block tags may sit anywhere in the text, on a line with other words or
// several to a line; they are moved onto lines of their own first, where the
// line reader finds them. Code, [nodtext] and fences are matched first so
// their contents stay as they are.
const prepare = new RegExp([
  /(?<code>(?:\[code(?:\s*=\s*\w*)?\]|<code>)(?<codebody>[\s\S]*?)(?:\[\/code\]|<\/code>))/.source,
  /(?<fence>^```[^\n]*\n(?<fencebody>[\s\S]*?)\n```[ \t]*$)/.source,
  /(?<plain>\[nodtext\][\s\S]*?\[\/nodtext\])/.source,
  /(?<table>\[table\][\s\S]*?\[\/table\]|<table>[\s\S]*?<\/table>)/.source,
  /(?<split>\[\/?(?:quote|expand)(?:(?:\s*=\s*|\s+)[^\]\n]*)?\]|<\/?(?:quote|blockquote|expand)>)/.source,
  /(?<hr>\[hr\]|<hr>)/.source,
  /<(?<ac>\/?)(?<at>b|strong|i|em|u|s|tn|spoilers?|br)>/.source
].join('|'), 'gim')

function cells(row: string, ctx: Context): TableCell[] {
  const found: TableCell[] = []
  for (const cell of row.matchAll(/\[(th|td)((?:\s[^\]]*)?)\]([\s\S]*?)\[\/\1\]/gi)) {
    const span = (name: string) => {
      const value = Number(new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, 'i').exec(cell[2])?.[1])
      return value > 1 ? Math.min(value, 50) : undefined
    }
    found.push({
      header: cell[1].toLowerCase() === 'th',
      colspan: span('colspan'),
      rowspan: span('rowspan'),
      children: inlines(cell[3].trim(), ctx)
    })
  }
  return found
}

function readTable(text: string, ctx: Context): Extract<Block, { kind: 'table' }> {
  const table: Extract<Block, { kind: 'table' }> = { kind: 'table', head: [], body: [] }
  let section: 'head' | 'body' = 'body'
  const parts = /\[(thead|tbody)(?:\s[^\]]*)?\]|\[\/(thead|tbody)\]|\[tr(?:\s[^\]]*)?\]([\s\S]*?)\[\/tr\]/gi
  for (const part of text.matchAll(parts)) {
    if (part[1]) section = part[1].toLowerCase() === 'thead' ? 'head' : 'body'
    else if (part[2]) section = 'body'
    else {
      const row = cells(part[3], ctx)
      if (row.length) table[section].push(row)
    }
  }
  return table
}

export function parseDText(source: string, base: string, family?: Family): Block[] {
  const ctx: Context = { base, family, tables: [] }
  const text = source.replace(/\r\n?/g, '\n').replaceAll('\u0001', '').replace(prepare, (...args) => {
    const g = args.at(-1) as Record<string, string | undefined>
    if (g.code !== undefined) return `\n[code]\n${g.codebody!.replace(/^\n|\n$/g, '')}\n[/code]\n`
    if (g.fence !== undefined) return `\n[code]\n${g.fencebody}\n[/code]\n`
    if (g.plain !== undefined) return g.plain
    if (g.table !== undefined) {
      const table = readTable(g.table, ctx)
      if (!table.head.length && !table.body.length) return ''
      ctx.tables.push(table)
      return `\n\n\u0001${ctx.tables.length - 1}\u0001\n\n`
    }
    if (g.split !== undefined) {
      const tag = g.split.replace(/^<(\/?)blockquote>$/i, '<$1quote>').replace(/^<(\/?)(quote|expand)>$/i, '[$1$2]')
      return `\n${tag}\n`
    }
    if (g.hr !== undefined) return '\n\n[hr]\n\n'
    const name = ({ strong: 'b', em: 'i' } as Record<string, string>)[g.at!.toLowerCase()] ?? g.at!.toLowerCase()
    return `[${g.ac}${name}]`
  })
  return parseLines(text.split('\n'), ctx)
}

const jump = /^(?:\*+\s+)?(?:\d+\.\s*)?(?:"[^"\n]+":#\S*|\[\[#[^\]]*\]\])\s*$/
const blockOpen = /^\[(quote|expand|spoilers?|code)(?:[= ]([^\]]*))?\]\s*$/i

function parseLines(lines: string[], ctx: Context): Block[] {
  const { base } = ctx
  const blocks: Block[] = []
  let paragraph: string[] = []
  let list: { depth: number; children: Inline[] }[] = []

  const flush = () => {
    const text = paragraph.join('\n').trim()
    if (text) blocks.push({ kind: 'p', children: inlines(text, ctx) })
    paragraph = []
    if (list.length) blocks.push({ kind: 'list', items: list })
    list = []
  }

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const trimmed = line.trim()
    const open = blockOpen.exec(trimmed)
    if (open) {
      const tag = open[1].toLowerCase().replace(/s$/, '')
      const close = new RegExp(`^\\[/${tag}s?\\]\\s*$`, 'i')
      const opener = new RegExp(`^\\[${tag}s?(?:[= ][^\\]]*)?\\]\\s*$`, 'i')
      let depth = 1
      let end = index + 1
      for (; end < lines.length; end++) {
        const candidate = lines[end].trim()
        if (opener.test(candidate)) depth++
        else if (close.test(candidate) && --depth === 0) break
      }
      flush()
      const inner = lines.slice(index + 1, end)
      // A table of contents is only jumps; without them nothing is left.
      if ((tag === 'expand' || tag === 'quote') && !inner.some((row) => row.trim() && !jump.test(row.trim()))) {
        index = end
        continue
      }
      const title = open[2]?.replace(/^\s*=\s*/, '').trim()
      if (tag === 'code') blocks.push({ kind: 'code', text: inner.join('\n') })
      else if (tag === 'quote') blocks.push({ kind: 'quote', children: parseLines(inner, ctx) })
      else blocks.push({ kind: 'expand', title: title || (tag === 'spoiler' ? 'Spoiler' : 'Show more'), children: parseLines(inner, ctx) })
      index = end
      continue
    }
    const table = /^\u0001(\d+)\u0001$/.exec(trimmed)
    if (table) {
      flush()
      blocks.push(ctx.tables[Number(table[1])])
      continue
    }
    if (/^\[hr\]$/i.test(trimmed)) {
      flush()
      blocks.push({ kind: 'hr' })
      continue
    }
    const figure = /^!(post|asset) #(\d+)(?::\s+(.+))?$/i.exec(trimmed)
    if (figure) {
      flush()
      blocks.push({
        kind: 'figure',
        id: Number(figure[2]),
        asset: figure[1].toLowerCase() === 'asset',
        caption: figure[3] ? inlines(figure[3], ctx) : []
      })
      continue
    }
    const heading = /^h([1-6])(?:#[\w/#!:&-]+)?\.\s*(.*)$/i.exec(trimmed)
    if (heading) {
      flush()
      blocks.push({ kind: 'h', level: Number(heading[1]), children: inlines(heading[2], ctx) })
      continue
    }
    if (jump.test(trimmed)) continue
    const item = /^(\*+)\s+(.*)$/.exec(trimmed)
    if (item) {
      if (paragraph.length) {
        const pending = list
        list = []
        flush()
        list = pending
      }
      list.push({ depth: item[1].length, children: inlines(item[2], ctx) })
      continue
    }
    if (!trimmed) {
      flush()
      continue
    }
    if (list.length) flush()
    paragraph.push(line)
  }
  flush()
  return blocks
}

/** Every run of inline text a page holds, in order. */
function eachInline(blocks: Block[], visit: (nodes: Inline[]) => void) {
  for (const block of blocks) {
    if (block.kind === 'p' || block.kind === 'h') visit(block.children)
    else if (block.kind === 'list') block.items.forEach((item) => visit(item.children))
    else if (block.kind === 'figure') visit([{ kind: 'embed', id: block.id, asset: block.asset }, ...block.caption])
    else if (block.kind === 'table') [...block.head, ...block.body].forEach((row) => row.forEach((cell) => visit(cell.children)))
    else if (block.kind === 'quote' || block.kind === 'expand') eachInline(block.children, visit)
  }
}

function eachNode(blocks: Block[], visit: (node: Exclude<Inline, string>) => void) {
  const walk = (nodes: Inline[]) => {
    for (const node of nodes) {
      if (typeof node === 'string') continue
      visit(node)
      if ('children' in node) walk(node.children)
      else if (node.kind === 'link' || node.kind === 'pool') walk(node.label)
    }
  }
  eachInline(blocks, walk)
}

/** The example posts, or with assets the example assets, a page shows, in order, without repeats. */
export function embeddedPosts(blocks: Block[], assets = false): number[] {
  const ids = new Set<number>()
  eachNode(blocks, (node) => {
    if (node.kind === 'embed' && node.asset === assets) ids.add(node.id)
  })
  return [...ids]
}

/** The titles of the wiki pages a page links to, without repeats. */
export function wikiLinks(blocks: Block[]): string[] {
  const titles = new Set<string>()
  eachNode(blocks, (node) => {
    if (node.kind === 'wiki') titles.add(node.title)
  })
  return [...titles]
}

/** A list item that opens with an example picture, as Danbooru's galleries of versions. */
export function leadingEmbed(children: Inline[]) {
  const first = children.find((node) => typeof node !== 'string' || node.trim())
  return typeof first === 'object' && first.kind === 'embed' ? first : undefined
}
