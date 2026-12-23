import { BoardHttpError, BoardNetworkError, Danbooru2, Moebooru, type Post, type PostCursor, type TagSuggestion } from 'zen-bridge'
import { ratingTerms, type SearchFilters, type SearchSort } from '@/modules/searchQuery'
import { artistLinks, type Artist } from '@/modules/artistLinks'

export type { Post, PostCursor, PostRelations, TagSuggestion } from 'zen-bridge'

const danbooruOrder: Record<SearchSort, string> = {
  newest: '',
  oldest: 'id',
  score: 'score',
  favorites: 'favcount'
}

export interface CommentaryText {
  title: string
  /** DText on Danbooru. */
  description: string
}

/** What the artist wrote about a post. Either side may be missing. */
export interface ArtistCommentary {
  original?: CommentaryText
  translated?: CommentaryText
}

/** A comment under a post, the same on both board families; oldest first in a list. */
export interface PostComment {
  id: number
  author: string
  /** The author's board user id, where the board gives it. */
  authorId?: number
  /** Danbooru's user level, such as "Member" or "Moderator". */
  authorLevel?: string
  /** DText on Danbooru, Moebooru's own markup elsewhere. */
  body: string
  score?: number
  createdAt?: string
  updatedAt?: string
  deleted: boolean
  /** Pinned to the top by a moderator; Danbooru only. */
  sticky: boolean
}

/** A post's comments, and whether the board had more than one read returns. */
export interface PostComments {
  comments: PostComment[]
  capped: boolean
}

const commentLimit = 1000

export interface PoolFilters {
  name: string
  category: '' | 'series' | 'collection'
  order: 'updated' | 'created_at' | 'name' | 'post_count'
}

export interface PoolSummary {
  postIds: number[]
  description: string
  id: number
  name: string
  postCount?: number
  category: string
}

export const poolsPerPage = 20

function poolSummaries(rows: unknown): PoolSummary[] {
  if (!Array.isArray(rows)) throw new Error('Invalid pool list')
  return rows.flatMap((row) => {
    const id = commentNumber(row?.id)
    if (!id || row.is_deleted === true) return []
    const postIds: number[] = Array.isArray(row.post_ids) ? row.post_ids.filter(Number.isSafeInteger) : []
    return [{ id, postIds, description: commentText(row.description), name: commentText(row.name), postCount: commentNumber(row.post_count), category: commentText(row.category) }]
  })
}

/** A pool as the post view needs it: its name and every post in reading order. */
export interface PoolInfo {
  id: number
  name: string
  postIds: number[]
  postCount: number
}

/** The most posts of a Moebooru pool that are read to find a post's neighbours. */
const moebooruPoolLimit = 500

const commentText = (value: unknown) => typeof value === 'string' ? value : ''
const commentNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined

function commentList(rows: unknown, read: (row: Record<string, unknown>) => PostComment | undefined): PostComments {
  const list = (Array.isArray(rows) ? rows : [])
    .map((row) => row && typeof row === 'object' ? read(row as Record<string, unknown>) : undefined)
    .filter((comment): comment is PostComment => Boolean(comment))
    .sort((a, b) => a.id - b.id)
  return { comments: list, capped: list.length >= commentLimit }
}

/** A file uploaded without a post, shaped as a post with no tags for the tiles. */
function assetPost(value: unknown): Post | undefined {
  const data = value as { id?: unknown; md5?: unknown; image_width?: unknown; image_height?: unknown; variants?: unknown }
  if (typeof data?.id !== 'number' || !Array.isArray(data.variants)) return
  const variants = data.variants as { type?: unknown; url?: unknown }[]
  const url = (type: string) => {
    const found = variants.find((variant) => variant.type === type)?.url
    return typeof found === 'string' ? found : undefined
  }
  return {
    id: data.id,
    md5: typeof data.md5 === 'string' ? data.md5 : '',
    rating: 'safe',
    votes: { up: 0, down: 0, score: 0 },
    files: { preview: url('360x360') ?? url('180x180'), sample: url('720x720'), full: url('original') },
    dimensions: { width: Number(data.image_width) || 0, height: Number(data.image_height) || 0 },
    tagCount: { all: 0 },
    tags: { all: [] }
  }
}

/** The category of the exactly named tag among a board's rows. */
function categoryOf(rows: unknown, name: string, field: 'category' | 'type') {
  const row = (Array.isArray(rows) ? rows : []).find((item) => item?.name === name)
  const value = row?.[field]
  return typeof value === 'number' ? value : undefined
}

const texts = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())) : []

const moebooruTagCategories = [0, 1, 3, 4]

// Signed reads add the account to the query string, as Tanaka's account
// requests do. zen-bridge's own sign-in sends an Authorization header, which
// needs a CORS preflight that the board does not answer for these requests.
function withQuery(path: string, values: Record<string, string>) {
  return path + (path.includes('?') ? '&' : '?') + new URLSearchParams(values).toString()
}

interface RelayAuth {
  username: string
  secret: string
  csrfToken: string
}

async function relayFetch(base: string, path: string, auth: RelayAuth, config?: RequestInit) {
  config?.signal?.throwIfAborted()
  const headers = new Headers(config?.headers)
  headers.set('Accept', 'application/json')
  headers.set('Content-Type', 'application/json')
  if (auth.csrfToken) headers.set('X-CSRF-TOKEN', auth.csrfToken)
  let response: Response
  try {
    response = await fetch(base + path, {
      ...config,
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify({ username: auth.username, secret: auth.secret })
    })
  } catch (error) {
    if (config?.signal?.aborted) throw error
    throw new BoardNetworkError(error)
  }
  const text = await response.text()
  let data: unknown = text
  if (text && (response.headers.get('content-type') ?? '').includes('json')) {
    try {
      data = JSON.parse(text)
    } catch {
      // Keep raw text when JSON parsing fails.
    }
  }
  if (!response.ok) throw new BoardHttpError(response.status, data)
  return data
}

export class MoebooruBoard extends Moebooru {
  async poolDetail(id: number) {
    const row = await this.fetch('/pool/show.json?' + new URLSearchParams({ id: String(id) }))
    return poolSummaries([row]).find(pool => pool.id === id)
  }

  async listPools({ name, order }: PoolFilters, page: number) {
    const query = new URLSearchParams({ page: String(page), order: order === 'created_at' ? 'date' : order })
    if (name) query.set('query', name)
    return poolSummaries(await this.fetch('/pool.json?' + query))
  }

  private signedAs?: Record<string, string>
  private relayAuth?: RelayAuth

  /**
   * Reads as this account. The secret is an API key with the `apikey:` prefix,
   * or the salted password hash the board expects in password_hash.
   */
  signIn(login: string, secret: string) {
    this.signedAs = secret.startsWith('apikey:')
      ? { username: login, api_key: secret.slice('apikey:'.length) }
      : { login, password_hash: secret }
    this.relayAuth = undefined
  }

  /** Sends read requests as POST to Tanaka's relay with credentials in the body. */
  signInViaRelay(username: string, secret: string, csrfToken: string) {
    this.signedAs = undefined
    this.relayAuth = { username, secret, csrfToken }
  }

  override async fetch(path: string, config?: RequestInit) {
    if (this.relayAuth) return relayFetch(this.base, path, this.relayAuth, config)
    return super.fetch(path, config)
  }

  protected async requestPath(uri: string) {
    if (!this.signedAs) return super.requestPath(uri)
    return withQuery(uri, this.signedAs)
  }

  async suggestTags(term: string, signal?: AbortSignal): Promise<TagSuggestion[]> {
    const name = term.trim().toLowerCase().replace(/\s+/g, '_').replaceAll('*', '')
    if (name.length < 2) return []

    const query = new URLSearchParams({ name, order: 'count', limit: '12' })
    const rows = await this.fetch('/tag.json?' + query, { signal })
    const suggestions = new Map<string, TagSuggestion>()
    for (const row of Array.isArray(rows) ? rows : []) {
      if (typeof row?.name !== 'string' || !row.name || suggestions.has(row.name)) continue
      // Circles and faults have no dedicated group in the search UI.
      const category = moebooruTagCategories.includes(row.type) ? row.type : 0
      suggestions.set(row.name, { value: row.name, category })
    }
    return [...suggestions.values()]
  }

  /** The artist named exactly so; Moebooru lists only the links, all current. */
  async artistEntry(name: string): Promise<Artist | undefined> {
    const rows = await this.fetch('/artist.json?' + new URLSearchParams({ name }))
    const row = (Array.isArray(rows) ? rows : []).find((item) => item?.name === name)
    if (!row) return
    return { name, otherNames: [], banned: false, links: artistLinks(texts(row.urls).map((url) => ({ url, active: true }))) }
  }

  /** Moebooru numbers artist, copyright and character as Danbooru does; its 5 and 6 are circles and faults. */
  /** All comments under a post; Moebooru returns them in one list without paging. */
  async postComments(postId: number): Promise<PostComments> {
    const rows = await this.fetch('/comment.json?' + new URLSearchParams({ post_id: String(postId) }))
    return commentList(rows, (row) => {
      const id = commentNumber(row.id)
      if (!id) return
      return {
        id,
        author: commentText(row.creator),
        authorId: commentNumber(row.creator_id),
        body: commentText(row.body),
        createdAt: commentText(row.created_at) || undefined,
        deleted: false,
        sticky: false
      }
    })
  }

  /**
   * A pool and its posts in order. Moebooru lists posts only with their full
   * records, so one request reads up to 500 of them and a longer pool is cut.
   */
  async poolInfo(id: number): Promise<PoolInfo | undefined> {
    const row = await this.fetch('/pool/show.json?' + new URLSearchParams({ id: String(id) })) as Record<string, unknown> | null
    if (!row || typeof row !== 'object') return
    const postCount = commentNumber(row.post_count) ?? 0
    const rows = await this.fetch('/post.json?' + new URLSearchParams({ tags: `pool:${id}`, limit: String(Math.min(Math.max(postCount, 1), moebooruPoolLimit)) }))
    const postIds = (Array.isArray(rows) ? rows : []).map((item) => commentNumber(item?.id)).filter((value): value is number => value !== undefined)
    return { id, name: commentText(row.name), postIds, postCount }
  }

  async tagCategory(name: string) {
    const query = new URLSearchParams({ name, limit: '20' })
    const category = categoryOf(await this.fetch('/tag.json?' + query), name, 'type')
    return category !== undefined && moebooruTagCategories.includes(category) ? category : undefined
  }
}

export type NotePost = Post & { embeddedNotes?: boolean; hasNotes?: boolean }

export class DanbooruBoard extends Danbooru2 {
  constructor(base: string) {
    super(base)
    const convert = this.converter.post
    this.converter.post = (data): NotePost => {
      const post = convert(data)
      const row = data as { last_noted_at?: string | null; bit_flags?: number; media_asset?: { variants?: { url: string; width: number }[] } }
      const variants = row.media_asset?.variants
      const sample = Array.isArray(variants) && variants.find(v => v?.url === post.files.sample)
      if (sample && sample.width > 0) post.dimensions.sampleWidth = sample.width
      // Danbooru stores has_embedded_notes in the low bit, independent of tags.
      return {
        ...post,
        embeddedNotes: Boolean(Number(row.bit_flags) & 1),
        hasNotes: row.last_noted_at === undefined ? undefined : Boolean(row.last_noted_at)
      }
    }
  }


  // The default page can cut off translations halfway through a comic.
  async postNotes(postId: number) {
    const query = new URLSearchParams({ 'search[post_id]': String(postId), 'search[is_active]': 'true', limit: '1000' })
    const rows = await this.fetch('/notes.json?' + query)
    if (!Array.isArray(rows)) throw new Error('Invalid notes response')
    return rows.map(row => this.converter.note!(row))
  }

  async poolDetail(id: number) {
    const query = new URLSearchParams({
      'search[id]': String(id), only: 'id,name,description,post_ids,category,post_count,is_deleted'
    })
    return poolSummaries(await this.fetch('/pools.json?' + query)).find(pool => pool.id === id)
  }

  async listPools({ name, category, order }: PoolFilters, page: number) {
    const query = new URLSearchParams({
      page: String(page), limit: String(poolsPerPage), only: 'id,name,post_ids,post_count,category,is_deleted',
      'search[is_deleted]': 'false'
    })
    if (category) query.set('search[category]', category)
    if (order !== 'updated') query.set('search[order]', order)
    if (name) query.set('search[name_contains]', name)
    return poolSummaries(await this.fetch('/pools.json?' + query))
  }

  private signedAs?: { login: string; apiKey: string }
  private relayAuth?: RelayAuth

  /** Reads as this account with its API key, which the board applies to the request's permissions. */
  signIn(login: string, apiKey: string) {
    this.signedAs = { login, apiKey }
    this.relayAuth = undefined
  }

  /** Sends read requests as POST to Tanaka's relay with credentials in the body. */
  signInViaRelay(username: string, secret: string, csrfToken: string) {
    this.signedAs = undefined
    this.relayAuth = { username, secret, csrfToken }
  }

  override async fetch(path: string, config?: RequestInit) {
    if (this.relayAuth) return relayFetch(this.base, path, this.relayAuth, config)
    return super.fetch(path, config)
  }

  protected requestPath(path: string) {
    if (!this.signedAs) return super.requestPath(path)
    return withQuery(path, { login: this.signedAs.login, api_key: this.signedAs.apiKey })
  }

  async artistEntry(name: string): Promise<Artist | undefined> {
    const query = new URLSearchParams({ 'search[name]': name, only: 'name,other_names,group_name,is_banned,is_deleted,urls' })
    const rows = await this.fetch('/artists.json?' + query)
    const row = (Array.isArray(rows) ? rows : []).find((item) => item?.name === name && !item.is_deleted)
    if (!row) return
    const urls = (Array.isArray(row.urls) ? row.urls : [])
      .filter((item: { url?: unknown }) => typeof item?.url === 'string')
      .map((item: { url: string; is_active?: unknown }) => ({ url: item.url, active: item.is_active !== false }))
    return {
      name,
      otherNames: texts(row.other_names),
      group: typeof row.group_name === 'string' && row.group_name.trim() ? row.group_name.trim() : undefined,
      banned: row.is_banned === true,
      links: artistLinks(urls)
    }
  }

  /** The artist's own text for a post, with the board's translation when it has one. */
  async artistCommentary(postId: number): Promise<ArtistCommentary | undefined> {
    const query = new URLSearchParams({
      'search[post_id]': String(postId),
      only: 'original_title,original_description,translated_title,translated_description',
      limit: '1'
    })
    const rows = await this.fetch('/artist_commentaries.json?' + query)
    const row = Array.isArray(rows) ? rows[0] : undefined
    if (!row) return
    const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
    const original = { title: text(row.original_title), description: text(row.original_description) }
    const translated = { title: text(row.translated_title), description: text(row.translated_description) }
    const has = (part: CommentaryText) => Boolean(part.title || part.description)
    if (!has(original) && !has(translated)) return
    return { original: has(original) ? original : undefined, translated: has(translated) ? translated : undefined }
  }

  /** Comments under a post. The author comes nested, as the flat creator name is gone from the API. */
  async postComments(postId: number): Promise<PostComments> {
    const query = new URLSearchParams({
      group_by: 'comment',
      'search[post_id]': String(postId),
      only: 'id,body,score,created_at,updated_at,is_deleted,is_sticky,creator[id,name,level_string]',
      limit: String(commentLimit)
    })
    const rows = await this.fetch('/comments.json?' + query)
    return commentList(rows, (row) => {
      const id = commentNumber(row.id)
      if (!id) return
      const creator = (row.creator ?? {}) as Record<string, unknown>
      return {
        id,
        author: commentText(creator.name),
        authorId: commentNumber(creator.id),
        authorLevel: commentText(creator.level_string) || undefined,
        body: commentText(row.body),
        score: commentNumber(row.score),
        createdAt: commentText(row.created_at) || undefined,
        updatedAt: commentText(row.updated_at) || undefined,
        deleted: row.is_deleted === true,
        sticky: row.is_sticky === true
      }
    })
  }

  /**
   * The pools a post belongs to, each with the ids of its posts in order. The
   * post's own record no longer names its pools, so the board is asked which
   * pools hold it; one request carries everything.
   */
  async postPools(postId: number): Promise<PoolInfo[]> {
    const query = new URLSearchParams({ 'search[post_ids_include_all]': String(postId), only: 'id,name,post_ids,post_count,is_deleted', limit: '20' })
    const rows = await this.fetch('/pools.json?' + query)
    return (Array.isArray(rows) ? rows : []).flatMap((row): PoolInfo[] => {
      if (!row || row.is_deleted === true || typeof row.id !== 'number') return []
      const postIds = (Array.isArray(row.post_ids) ? row.post_ids : []).filter((value: unknown): value is number => typeof value === 'number')
      return [{ id: row.id, name: commentText(row.name), postIds, postCount: commentNumber(row.post_count) ?? postIds.length }]
    })
  }

  async tagCategory(name: string) {
    const query = new URLSearchParams({ 'search[name]': name, only: 'name,category', limit: '1' })
    return categoryOf(await this.fetch('/tags.json?' + query), name, 'category')
  }

  /** Categories of several tags in one request; tags the board lacks are left out. */
  async tagCategories(names: string[]) {
    const query = new URLSearchParams({ 'search[name_comma]': names.join(','), only: 'name,category', limit: String(names.length) })
    const rows = await this.fetch('/tags.json?' + query)
    const found = new Map<string, number>()
    for (const row of Array.isArray(rows) ? rows : []) {
      if (typeof row?.name === 'string' && typeof row.category === 'number') found.set(row.name, row.category)
    }
    return found
  }

  /** Board-wide post counts and categories of several tags; tags the board lacks are left out. */
  async tagCounts(names: string[]) {
    const query = new URLSearchParams({ 'search[name_comma]': names.join(','), only: 'name,category,post_count', limit: String(names.length) })
    const rows = await this.fetch('/tags.json?' + query)
    const found = new Map<string, { category: number; count: number }>()
    for (const row of Array.isArray(rows) ? rows : []) {
      if (typeof row?.name === 'string' && typeof row.category === 'number' && typeof row.post_count === 'number') {
        found.set(row.name, { category: row.category, count: row.post_count })
      }
    }
    return found
  }

  /** Media assets by id, the pictures behind "!asset" in wiki pages. */
  async mediaAssets(ids: number[]) {
    const query = new URLSearchParams({ 'search[id]': ids.join(','), limit: String(ids.length) })
    const rows = await this.fetch('/media_assets.json?' + query)
    return (Array.isArray(rows) ? rows : []).map(assetPost).filter((post): post is Post => Boolean(post))
  }

  searchPosts(terms: string[], { sort, width, height, ratings }: SearchFilters, page: number | PostCursor, limit: number) {
    const controls = new Map<string, string>()
    if (danbooruOrder[sort]) controls.set('order', danbooruOrder[sort])
    if (width) controls.set('width', `>=${width}`)
    if (height) controls.set('height', `>=${height}`)

    const tags = terms.filter((term) => !controls.has(term.split(':')[0]))
    for (const [name, value] of controls) tags.push(`${name}:${value}`)
    if (!tags.some((term) => /^-?rating:/i.test(term))) tags.push(...ratingTerms('danbooru2', ratings))
    const pagination = typeof page === 'number' ? { page } : { cursor: page }
    return this.posts({ tags, limit, ...pagination })
  }
}

