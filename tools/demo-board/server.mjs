// A Danbooru2-compatible board for screenshots and demos, serving
// public-domain prints from The Met (see README.md). No dependencies.
//
//   node tools/demo-board/fetch.mjs    # once: images and metadata into .cache/
//   node tools/demo-board/server.mjs   # http://ukiyo.localhost:5190
import { createServer } from 'node:http'
import { readFileSync, existsSync, createReadStream } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const cache = join(root, '.cache')
const port = Number(process.env.DEMO_BOARD_PORT) || 5190
const host = process.env.DEMO_BOARD_HOST || '127.0.0.1'

if (!existsSync(join(cache, 'board.json'))) {
  console.error('Run `node tools/demo-board/fetch.mjs` first.')
  process.exit(1)
}
const board = JSON.parse(readFileSync(join(cache, 'board.json'), 'utf8'))
const { posts, tags, artists, wikis, pools } = board
const byId = new Map(posts.map(post => [post.id, post]))
const tagByName = new Map(tags.map(tag => [tag.name, tag]))

// --- Search -----------------------------------------------------------------

function compare(op, value, wanted) {
  const n = Number(wanted)
  switch (op) {
    case '>=': return value >= n
    case '<=': return value <= n
    case '>': return value > n
    case '<': return value < n
    default: return value === n
  }
}

function matcher(term) {
  const negate = term.startsWith('-')
  if (negate) term = term.slice(1)
  const colon = term.indexOf(':')
  const [name, value] = colon > 0 ? [term.slice(0, colon).toLowerCase(), term.slice(colon + 1)] : [undefined, term]
  let test
  switch (name) {
    case 'rating': {
      const wanted = value.split(',').map(r => r[0]?.toLowerCase())
      test = post => wanted.includes(post.rating)
      break
    }
    case 'id': {
      if (value.includes(',')) {
        const ids = new Set(value.split(',').map(Number).filter(Number.isFinite))
        test = post => ids.has(post.id)
        break
      }
      const [, op, num] = value.match(/^(>=|<=|>|<)?(\d+)$/) ?? []
      test = num ? post => compare(op, post.id, num) : () => true
      break
    }
    case 'width': case 'height': case 'score': case 'favcount': {
      const field = { favcount: 'fav_count', width: 'image_width', height: 'image_height' }[name] ?? name
      const [, op, num] = value.match(/^(>=|<=|>|<)?(\d+)$/) ?? []
      test = num ? post => compare(op, post[field], num) : () => true
      break
    }
    case 'pool': test = post => pools.some(pool => String(pool.id) === value && pool.post_ids.includes(post.id)); break
    case 'parent': test = post => post.id === Number(value) || post.parent_id === Number(value); break
    case 'status': case 'order': case 'limit': case 'date': test = () => true; break
    default: {
      if (name !== undefined) { test = () => true; break }
      if (value.includes('*')) {
        const pattern = new RegExp('^' + value.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$')
        test = post => post.tags.some(tag => pattern.test(tag))
      } else {
        test = post => post.tags.includes(value)
      }
    }
  }
  return negate ? post => !test(post) : test
}

function search(query) {
  const terms = (query.get('tags') ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const tests = terms.map(matcher)
  let found = posts.filter(post => tests.every(test => test(post)))
  const order = terms.find(term => term.startsWith('order:'))?.slice(6)
  const sorters = {
    score: (a, b) => b.score - a.score || b.id - a.id,
    favcount: (a, b) => b.fav_count - a.fav_count || b.id - a.id,
    id: (a, b) => a.id - b.id,
    id_asc: (a, b) => a.id - b.id
  }
  if (order === 'random') found = found.map(p => [Math.random(), p]).sort((a, b) => a[0] - b[0]).map(([, p]) => p)
  else found.sort(sorters[order] ?? ((a, b) => b.id - a.id))

  const limit = Math.min(Math.max(Number(query.get('limit')) || 20, 1), 200)
  const page = query.get('page') ?? '1'
  const cursor = page.match(/^([ab])(\d+)$/)
  if (cursor) {
    const id = Number(cursor[2])
    found = cursor[1] === 'b' ? found.filter(p => p.id < id) : found.filter(p => p.id > id).reverse().slice(0, limit).reverse()
    return found.slice(0, limit)
  }
  const n = Math.max(Number(page) || 1, 1)
  return found.slice((n - 1) * limit, n * limit)
}

// --- Rows -------------------------------------------------------------------

function only(row, fields) {
  if (!fields) return row
  const picked = {}
  for (const field of fields.split(',')) {
    const name = field.replace(/\[.*$/, '')
    if (name in row) picked[name] = row[name]
  }
  return picked
}

const list = (query, rows) => rows.map(row => only(row, query.get('only')))

function tagRows(query) {
  let rows = tags
  const name = query.get('search[name]')
  const comma = query.get('search[name_comma]')
  const matches = query.get('search[name_matches]')
  if (name) rows = rows.filter(tag => tag.name === name)
  if (comma) {
    const wanted = new Set(comma.split(','))
    rows = rows.filter(tag => wanted.has(tag.name))
  }
  if (matches) {
    const pattern = new RegExp('^' + matches.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$')
    rows = rows.filter(tag => pattern.test(tag.name))
  }
  return [...rows].sort((a, b) => b.post_count - a.post_count).slice(0, Number(query.get('limit')) || 20)
}

function autocomplete(query) {
  const raw = (query.get('search[query]') ?? '').toLowerCase().trim().replace(/\s+/g, '_')
  const negate = raw.startsWith('-')
  const term = negate ? raw.slice(1) : raw
  if (!term) return []
  const limit = Number(query.get('limit')) || 10
  return tags
    .filter(tag => tag.name.startsWith(term) || tag.name.split('_').some(word => word.startsWith(term)))
    .sort((a, b) => Number(b.name.startsWith(term)) - Number(a.name.startsWith(term)) || b.post_count - a.post_count)
    .slice(0, limit)
    .map(tag => ({ type: 'tag-word', label: tag.name.replaceAll('_', ' '), value: (negate ? '-' : '') + tag.name, category: tag.category, post_count: tag.post_count }))
}

function poolRows(query) {
  let rows = pools
  const id = query.get('search[id]')
  const includes = query.get('search[post_ids_include_all]')
  const name = query.get('search[name_contains]') ?? query.get('search[name_matches]')
  const category = query.get('search[category]')
  if (id) rows = rows.filter(pool => String(pool.id) === id)
  if (includes) rows = rows.filter(pool => pool.post_ids.includes(Number(includes)))
  if (name) rows = rows.filter(pool => pool.name.toLowerCase().includes(name.toLowerCase().replaceAll('*', '')))
  if (category) rows = rows.filter(pool => pool.category === category)
  const order = query.get('search[order]')
  if (order === 'name') rows = [...rows].sort((a, b) => a.name.localeCompare(b.name))
  if (order === 'post_count') rows = [...rows].sort((a, b) => b.post_count - a.post_count)
  const limit = Number(query.get('limit')) || 20
  const page = Math.max(Number(query.get('page')) || 1, 1)
  return rows.slice((page - 1) * limit, page * limit)
}

function commentary(query) {
  const post = byId.get(Number(query.get('search[post_id]')))
  return post?.commentary ? [post.commentary] : []
}

function wikiRows(query) {
  const title = query.get('search[title]') ?? query.get('search[title_normalize]')
  return title ? wikis.filter(wiki => wiki.title === title) : wikis.slice(0, 20)
}

// --- HTTP -------------------------------------------------------------------

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' })
  res.end(typeof body === 'string' ? body : JSON.stringify(body))
}

const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://board')
  const path = url.pathname
  const query = url.searchParams

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Max-Age': '86400'
    })
    return res.end()
  }

  const image = path.match(/^\/data\/([\w.-]+\.jpg)$/)
  if (image) {
    const file = join(cache, 'images', image[1])
    if (!existsSync(file)) return send(res, 404, { success: false, message: 'Not found' })
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=86400' })
    return createReadStream(file).pipe(res)
  }

  if (req.method !== 'GET') return send(res, 403, { success: false, message: 'This demo board is read-only.' })

  let match
  if (path === '/posts.json' || path === '/posts') return send(res, 200, list(query, search(query)))
  if ((match = path.match(/^\/posts\/(\d+)(\.json)?$/))) {
    const post = byId.get(Number(match[1]))
    return post ? send(res, 200, only(post, query.get('only'))) : send(res, 404, { success: false, message: "That record was not found." })
  }
  if (path === '/tags.json') return send(res, 200, list(query, tagRows(query)))
  if (path === '/autocomplete.json') return send(res, 200, autocomplete(query))
  if (path === '/artists.json') {
    const name = query.get('search[name]') ?? query.get('name')
    return send(res, 200, list(query, name ? artists.filter(a => a.name === name) : artists))
  }
  if (path === '/artist_commentaries.json') return send(res, 200, list(query, commentary(query)))
  if (path === '/wiki_pages.json') return send(res, 200, list(query, wikiRows(query)))
  if ((match = path.match(/^\/wiki_pages\/([^/]+?)(\.json)?$/))) {
    const wiki = wikis.find(w => w.title === decodeURIComponent(match[1]) || String(w.id) === match[1])
    return wiki ? send(res, 200, wiki) : send(res, 404, { success: false, message: 'That record was not found.' })
  }
  if (path === '/pools.json') return send(res, 200, list(query, poolRows(query)))
  if ((match = path.match(/^\/pools\/(\d+)\.json$/))) {
    const pool = pools.find(p => p.id === Number(match[1]))
    return pool ? send(res, 200, pool) : send(res, 404, { success: false, message: 'That record was not found.' })
  }
  if (path === '/related_tag.json') return send(res, 200, { query: query.get('query') ?? '', related_tags: [] })
  if (['/comments.json', '/notes.json', '/post_flags.json', '/media_assets.json', '/favorites.json', '/post_votes.json', '/users.json'].includes(path)) {
    return send(res, 200, [])
  }
  if (path === '/profile.json') return send(res, 401, { success: false, message: 'This demo board has no accounts.' })
  if (path === '/' ) return send(res, 200, `Tanaka demo board: ${posts.length} public-domain prints. Add http://ukiyo.localhost:${port} as a Danbooru2 board.\n`, 'text/plain; charset=utf-8')
  return send(res, 404, { success: false, message: 'Not found' })
})

server.listen(port, host, () => {
  console.log(`Demo board with ${posts.length} posts on http://ukiyo.localhost:${port} (also http://${host}:${port})`)
})
