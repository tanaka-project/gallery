// Downloads the public-domain prints listed in catalog.json into .cache/
// and builds .cache/board.json for server.mjs. No dependencies.
//
//   node tools/demo-board/fetch.mjs
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const cache = join(root, '.cache')
const imagesDir = join(cache, 'images')
mkdirSync(imagesDir, { recursive: true })

const catalog = JSON.parse(readFileSync(join(root, 'catalog.json'), 'utf8'))

// Minimal JPEG SOF parser so we need no external image tooling.
function jpegSize(buf) {
  let offset = 2
  while (offset < buf.length) {
    if (buf[offset] !== 0xff) break
    const marker = buf[offset + 1]
    offset += 2
    if (marker === 0xd8 || marker === 0xd9) continue
    const len = buf.readUInt16BE(offset)
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { height: buf.readUInt16BE(offset + 3), width: buf.readUInt16BE(offset + 5) }
    }
    offset += len
  }
  return { width: 600, height: 600 }
}

const now = '2026-01-01T12:00:00.000Z'
const tagCounts = new Map() // name -> { category, count }
const addTag = (name, category) => {
  const cur = tagCounts.get(name) ?? { category, count: 0 }
  cur.count += 1
  tagCounts.set(name, cur)
}

const posts = []
for (const entry of catalog.posts) {
  const file = join(imagesDir, `${entry.id}.jpg`)
  let buf
  if (existsSync(file)) {
    buf = readFileSync(file)
  } else {
    const res = await fetch(entry.image_url, {
      headers: { 'User-Agent': 'TanakaDemoBoard/1.0 (https://github.com/tanaka-project/gallery)' }
    })
    if (!res.ok) throw new Error(`Failed to fetch ${entry.image_url}: ${res.status}`)
    buf = Buffer.from(await res.arrayBuffer())
    writeFileSync(file, buf)
    console.log(`downloaded ${entry.id}/${catalog.posts.length}: ${entry.title.slice(0, 50)}`)
  }

  const md5 = createHash('md5').update(buf).digest('hex')
  const { width, height } = jpegSize(buf)
  const filePath = `/data/${entry.id}.jpg`

  for (const t of entry.tags_general) addTag(t, 0)
  for (const t of entry.tags_artist) addTag(t, 1)
  for (const t of entry.tags_copyright) addTag(t, 3)
  for (const t of entry.tags_meta) addTag(t, 5)

  const allTags = [
    ...entry.tags_artist,
    ...entry.tags_copyright,
    ...entry.tags_general,
    ...entry.tags_meta
  ]

  const poolStrings = entry.pool_ids.map(id => `pool:${id}`).join(' ')
  const created = new Date(Date.UTC(2026, 0, entry.id, 12, 0, 0)).toISOString()

  posts.push({
    id: entry.id,
    created_at: created,
    updated_at: created,
    uploader_id: 1,
    uploader_name: 'tanaka_demo',
    score: entry.score,
    up_score: entry.score,
    down_score: 0,
    fav_count: entry.fav_count,
    source: entry.source,
    md5,
    rating: entry.rating,
    image_width: width,
    image_height: height,
    file_ext: 'jpg',
    file_size: buf.length,
    file_url: filePath,
    large_file_url: filePath,
    preview_file_url: filePath,
    media_asset: {
      id: entry.id,
      image_width: width,
      image_height: height,
      file_ext: 'jpg',
      file_size: buf.length,
      variants: [
        { type: '360x360', url: filePath, width, height, file_ext: 'jpg' },
        { type: '720x720', url: filePath, width, height, file_ext: 'jpg' },
        { type: 'original', url: filePath, width, height, file_ext: 'jpg' }
      ]
    },
    tag_string: allTags.join(' '),
    tag_string_general: entry.tags_general.join(' '),
    tag_string_artist: entry.tags_artist.join(' '),
    tag_string_copyright: entry.tags_copyright.join(' '),
    tag_string_character: '',
    tag_string_meta: entry.tags_meta.join(' '),
    tag_count: allTags.length,
    tag_count_general: entry.tags_general.length,
    tag_count_artist: entry.tags_artist.length,
    tag_count_copyright: entry.tags_copyright.length,
    tag_count_character: 0,
    tag_count_meta: entry.tags_meta.length,
    pool_string: poolStrings,
    parent_id: null,
    has_children: false,
    has_active_children: false,
    is_banned: false,
    is_deleted: false,
    is_flagged: false,
    is_pending: false,
    last_noted_at: null,
    bit_flags: 0,
    // Internal fields used by server.mjs
    tags: allTags,
    commentary: {
      id: entry.id,
      post_id: entry.id,
      original_title: entry.title,
      original_description: `${entry.artist_display}, ${entry.date}. ${entry.medium}. ${entry.credit_line}. Public domain (CC0) via The Metropolitan Museum of Art.`,
      translated_title: '',
      translated_description: ''
    }
  })
}

let tagId = 1
const tags = [...tagCounts.entries()]
  .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
  .map(([name, info]) => ({
    id: tagId++,
    name,
    category: info.category,
    post_count: info.count,
    is_deprecated: false
  }))

const artists = [
  {
    id: 1,
    name: 'katsushika_hokusai',
    other_names: ['Hokusai', '葛飾北斎'],
    group_name: 'Ukiyo-e',
    is_banned: false,
    is_deleted: false,
    urls: [{ url: 'https://www.metmuseum.org/art/collection/search?q=Katsushika+Hokusai', is_active: true }]
  },
  {
    id: 2,
    name: 'utagawa_hiroshige',
    other_names: ['Hiroshige', '歌川広重'],
    group_name: 'Ukiyo-e',
    is_banned: false,
    is_deleted: false,
    urls: [{ url: 'https://www.metmuseum.org/art/collection/search?q=Utagawa+Hiroshige', is_active: true }]
  },
  {
    id: 3,
    name: 'utagawa_kuniyoshi',
    other_names: ['Kuniyoshi', '歌川国芳'],
    group_name: 'Ukiyo-e',
    is_banned: false,
    is_deleted: false,
    urls: [{ url: 'https://www.metmuseum.org/art/collection/search?q=Utagawa+Kuniyoshi', is_active: true }]
  }
]

const wikis = [
  { id: 1, title: 'ukiyo-e', body: 'Japanese woodblock prints and paintings from the 17th through 19th centuries. All prints on this demo board are public-domain (CC0) works from The Metropolitan Museum of Art.', other_names: ['woodblock_print'], is_deleted: false, created_at: now },
  { id: 2, title: 'mount_fuji', body: 'Japan’s highest peak, a recurring subject in Edo-period prints including Hokusai’s Thirty-six Views of Mount Fuji.', other_names: ['fuji'], is_deleted: false, created_at: now },
  { id: 3, title: 'cat', body: 'Domestic cats and feline spirits in Edo-period prints.', other_names: ['neko'], is_deleted: false, created_at: now }
]

const pools = catalog.pools.map(pool => {
  const post_ids = catalog.posts.filter(p => p.pool_ids.includes(pool.id)).map(p => p.id)
  return {
    id: pool.id,
    name: pool.name,
    description: pool.description,
    category: pool.category,
    post_ids,
    post_count: post_ids.length,
    is_active: true,
    is_deleted: false,
    created_at: now,
    updated_at: now
  }
})

writeFileSync(join(cache, 'board.json'), JSON.stringify({ posts, tags, artists, wikis, pools }))
console.log(`Built .cache/board.json: ${posts.length} posts, ${tags.length} tags, ${pools.length} pools`)
