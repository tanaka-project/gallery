// A small reader for the wiki markup of Danbooru (DText) and Moebooru, which
// share most of it. It builds a tree that components/dtext.vue renders as Vue
// nodes, so board text never reaches the page as HTML. Anything it does not
// know stays as plain text.

export type Inline =
  | string
  | { kind: 'b' | 'i' | 'u' | 's' | 'spoiler' | 'tn'; children: Inline[] }
  | { kind: 'wiki'; title: string; label: string }
  | { kind: 'search'; tags: string; label: string }
  | { kind: 'link'; href: string; label: Inline[] }
  | { kind: 'post'; id: number }
  /** "!post #id" or "!asset #id": an example picture. Assets are files
      uploaded without a post, so they have no rating. */
  | { kind: 'embed'; id: number; asset: boolean }
  | { kind: 'asset'; id: number }
  | { kind: 'br' }

export type Block =
  | { kind: 'p'; children: Inline[] }
  | { kind: 'h'; level: number; children: Inline[] }
  | { kind: 'list'; items: { depth: number; children: Inline[] }[] }
  | { kind: 'quote'; children: Block[] }
  | { kind: 'expand'; title: string; children: Block[] }
  | { kind: 'code'; text: string }

/** Only web links survive; board-relative paths resolve against the board. */
export function safeHref(value: string, base: string) {
  try {
    const url = new URL(value, base ? base + '/' : undefined)
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href
  } catch {
    // Not a link.
  }
}

const formats = ['b', 'i', 'u', 's', 'spoiler', 'tn'] as const
type Format = typeof formats[number]

// One alternation, tried left to right at each position.
const inlinePattern = new RegExp([
  /\[\[([^\]|]+?)(?:\|([^\]]*))?\]\]/.source, // 1,2 [[title|label]]
  /\{\{([^}|]+?)(?:\|([^}]*))?\}\}/.source, // 3,4 {{tags|label}}
  /"([^"\n]+)":\[([^\]\s]+)\]/.source, // 5,6 "label":[url]
  /"([^"\n]+)":((?:https?:\/\/|\/)[^\s<>"]*[^\s<>".,;:!?)\]])/.source, // 7,8 "label":url
  /\[url=([^\]\s]+)\]([\s\S]*?)\[\/url\]/.source, // 9,10
  /\[url\]([^[\s]+)\[\/url\]/.source, // 11
  /<(https?:\/\/[^>\s]+)>/.source, // 12
  /(https?:\/\/[^\s<>"[\]]*[^\s<>"[\].,;:!?)])/.source, // 13
  /(!?)(post|asset) #(\d+)/.source, // 14,15,16
  /\[(\/?)(b|i|u|s|spoiler|tn)\]/.source, // 17,18
  /\[br\]/.source,
  /\[nodtext\]([\s\S]*?)\[\/nodtext\]/.source // 19
].join('|'), 'gi')

/** "kei (keigarou)" → "kei": Danbooru's [[title|]] shorthand drops the qualifier. */
function pipeLabel(title: string) {
  return title.replace(/\s*\([^)]*\)\s*$/, '').replaceAll('_', ' ')
}

export function parseInline(text: string, base: string): Inline[] {
  const root: Inline[] = []
  const stack: { format: Format; children: Inline[]; open: string }[] = []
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

  let at = 0
  for (const match of text.matchAll(inlinePattern)) {
    pushText(text.slice(at, match.index))
    at = match.index + match[0].length
    const m = match
    if (m[1] !== undefined) {
      const title = m[1].split('#')[0].trim()
      const label = m[2] === undefined ? m[1].trim() : m[2].trim() || pipeLabel(title)
      push({ kind: 'wiki', title, label })
    } else if (m[3] !== undefined) {
      push({ kind: 'search', tags: m[3].trim(), label: (m[4] ?? m[3]).trim() })
    } else if (m[5] !== undefined || m[7] !== undefined || m[9] !== undefined) {
      const label = m[5] ?? m[7] ?? m[10] ?? ''
      const href = safeHref(m[6] ?? m[8] ?? m[9] ?? '', base)
      if (href) push({ kind: 'link', href, label: parseInline(label, base) })
      else pushText(label)
    } else if (m[11] !== undefined || m[12] !== undefined || m[13] !== undefined) {
      const raw = m[11] ?? m[12] ?? m[13] ?? ''
      const href = safeHref(raw, base)
      push(href ? { kind: 'link', href, label: [raw] } : raw)
    } else if (m[16] !== undefined) {
      const id = Number(m[16])
      const asset = m[15].toLowerCase() === 'asset'
      if (m[14]) push({ kind: 'embed', id, asset })
      else push(asset ? { kind: 'asset', id } : { kind: 'post', id })
    } else if (m[18] !== undefined) {
      const format = m[18].toLowerCase() as Format
      if (!m[17]) {
        stack.push({ format, children: [], open: m[0] })
      } else {
        const index = stack.map((frame) => frame.format).lastIndexOf(format)
        if (index === -1) {
          pushText(m[0])
        } else {
          // Close everything opened inside it as well.
          while (stack.length > index) {
            const frame = stack.pop()!
            push({ kind: frame.format, children: frame.children })
          }
        }
      }
    } else if (m[19] !== undefined) {
      pushText(m[19])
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

const blockOpen = /^\[(quote|expand|spoilers?|code)(?:[= ]([^\]]*))?\]\s*$/i
const tableTag = /(?<!\[)\[\/?(?:table|thead|tbody|tr|td|th|col|colgroup)(?:\s[^\]]*)?\](?!\])/gi

export function parseDText(source: string, base: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').replace(tableTag, ' ').split('\n')
  return parseLines(lines, base)
}

function parseLines(lines: string[], base: string): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  let list: { depth: number; children: Inline[] }[] = []

  const flush = () => {
    const text = paragraph.join('\n').trim()
    if (text) blocks.push({ kind: 'p', children: parseInline(text, base) })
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
      if (tag === 'code') blocks.push({ kind: 'code', text: inner.join('\n') })
      else if (tag === 'quote') blocks.push({ kind: 'quote', children: parseLines(inner, base) })
      else blocks.push({ kind: 'expand', title: open[2]?.trim() || (tag === 'spoiler' ? 'Spoiler' : 'Show more'), children: parseLines(inner, base) })
      index = end
      continue
    }
    const heading = /^h([1-6])(?:#[\w-]+)?\.\s*(.*)$/i.exec(trimmed)
    if (heading) {
      flush()
      blocks.push({ kind: 'h', level: Number(heading[1]), children: parseInline(heading[2], base) })
      continue
    }
    const item = /^(\*+)\s+(.*)$/.exec(trimmed)
    if (item) {
      if (paragraph.length) {
        const pending = list
        list = []
        flush()
        list = pending
      }
      list.push({ depth: item[1].length, children: parseInline(item[2], base) })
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

/** The example posts, or with assets the example assets, a page shows, in order, without repeats. */
export function embeddedPosts(blocks: Block[], assets = false): number[] {
  const ids = new Set<number>()
  const walk = (nodes: Inline[]) => {
    for (const node of nodes) {
      if (typeof node === 'string') continue
      if (node.kind === 'embed' && node.asset === assets) ids.add(node.id)
      else if ('children' in node) walk(node.children)
      else if (node.kind === 'link') walk(node.label)
    }
  }
  const visit = (list: Block[]) => {
    for (const block of list) {
      if (block.kind === 'p' || block.kind === 'h') walk(block.children)
      else if (block.kind === 'list') block.items.forEach((item) => walk(item.children))
      else if (block.kind === 'quote' || block.kind === 'expand') visit(block.children)
    }
  }
  visit(blocks)
  return [...ids]
}

/** The titles of the wiki pages a page links to, without repeats. */
export function wikiLinks(blocks: Block[]): string[] {
  const titles = new Set<string>()
  const walk = (nodes: Inline[]) => {
    for (const node of nodes) {
      if (typeof node === 'string') continue
      if (node.kind === 'wiki') titles.add(node.title)
      else if ('children' in node) walk(node.children)
      else if (node.kind === 'link') walk(node.label)
    }
  }
  const visit = (list: Block[]) => {
    for (const block of list) {
      if (block.kind === 'p' || block.kind === 'h') walk(block.children)
      else if (block.kind === 'list') block.items.forEach((item) => walk(item.children))
      else if (block.kind === 'quote' || block.kind === 'expand') visit(block.children)
    }
  }
  visit(blocks)
  return [...titles]
}

/** A list item that opens with an example picture, as Danbooru's galleries of versions. */
export function leadingEmbed(children: Inline[]) {
  const first = children.find((node) => typeof node !== 'string' || node.trim())
  return typeof first === 'object' && first.kind === 'embed' ? first : undefined
}
