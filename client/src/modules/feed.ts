import { ref } from 'vue'
import { searchLabel, type PinnedSearch } from '@/modules/activity'
import { postBoard, resolveBoard, tagPostBoard, type Board } from '@/modules/boards'
import { isFeedEligible } from '@/modules/feedEligibility'
import { hasTileImage } from '@/modules/postMedia'
import type { Post, PostCursor } from '@/modules/safebooru'
import { boardSearch, ratingOptions, type SearchFilters, type SearchRating } from '@/modules/searchQuery'

export const feedScope = 'feed'
export { isFeedEligible }

/** Pin IDs temporarily muted in the Feed for the current viewing session. */
export const feedMutedIds = ref<number[]>([])

export function isFeedPinMuted(id: number) {
  return feedMutedIds.value.includes(id)
}

export function toggleFeedPinMuted(id: number) {
  feedMutedIds.value = isFeedPinMuted(id)
    ? feedMutedIds.value.filter((item) => item !== id)
    : [...feedMutedIds.value, id]
}

export function clearFeedMutes() {
  feedMutedIds.value = []
}

const allRatings = ratingOptions.map((option) => option.value) as SearchRating[]

export function feedRatingsFromQuery(query: Record<string, unknown>): SearchRating[] | undefined {
  const raw = typeof query.rating === 'string' ? query.rating : ''
  if (!raw) return undefined
  const allowed = raw.split(',').filter((value): value is SearchRating => allRatings.includes(value as SearchRating))
  return allowed.length ? allowed : undefined
}

export function feedQueryFor(ratings: SearchRating[] | undefined): Record<string, string | undefined> {
  if (!ratings || ratings.length === allRatings.length) return { rating: undefined }
  return { rating: ratings.join(',') }
}

function postTime(post: Post): number {
  const parsed = Date.parse(String(post.createdAt ?? ''))
  return Number.isFinite(parsed) ? parsed : 0
}

function feedPostKey(post: Post, fallbackBoard: string): string {
  const source = postBoard(post) ?? fallbackBoard
  return post.md5 ?? `${source}:${post.id}`
}

interface FeedSource {
  pin: PinnedSearch
  label: string
  board: Board
  terms: string[]
  filters: SearchFilters
  checkRatings: SearchRating[] | undefined
  useCursor: boolean
  page: number
  lastRawId: number | undefined
  buffer: Post[]
  exhausted: boolean
  failed: boolean
  error: unknown
}

export interface FeedBatch {
  posts: Post[]
  failures: string[]
  ended: boolean
}

const sourceBatchSize = 20
const maxSkippedSourcePages = 2
const maxRefillRounds = 4

export function createFeedSession(
  pins: PinnedSearch[],
  feedRatings: SearchRating[] | undefined,
  omitPictureless: boolean
) {
  const seen = new Set<string>()
  const sources: FeedSource[] = []
  const initialFailures: string[] = []

  const globalRatings = feedRatings && feedRatings.length < allRatings.length ? feedRatings : undefined

  for (const pin of pins) {
    if (!isFeedEligible(pin)) continue
    const board = resolveBoard(pin.board)
    if (!board) {
      initialFailures.push(searchLabel(pin))
      continue
    }
    const { terms, filters } = boardSearch({ ...pin })
    const pinRatings = filters.ratings ?? [...allRatings]
    const effectiveRatings = globalRatings
      ? pinRatings.filter((r) => globalRatings.includes(r))
      : pinRatings
    if (!effectiveRatings.length) continue

    const effectiveFilters: SearchFilters = {
      ...filters,
      ratings: effectiveRatings.length === allRatings.length ? undefined : effectiveRatings
    }
    const hasExplicitRating = terms.some((term) => /^-?rating:/i.test(term))
    const checkRatings = board.family === 'danbooru2' && !board.aggregate && !hasExplicitRating
      ? effectiveFilters.ratings
      : undefined
    const useCursor = !board.aggregate && board.family === 'danbooru2' &&
      !terms.some((term) => /^(?:date|age|ordfav|ordfavgroup|ordvote|ordpool|random):/i.test(term))

    sources.push({
      pin,
      label: searchLabel(pin),
      board,
      terms,
      filters: effectiveFilters,
      checkRatings,
      useCursor,
      page: 1,
      lastRawId: undefined,
      buffer: [],
      exhausted: false,
      failed: false,
      error: undefined
    })
  }

  async function fillSource(source: FeedSource) {
    if (source.exhausted || source.failed) return
    for (let skipped = 0; skipped <= maxSkippedSourcePages; skipped++) {
      const pagination: number | PostCursor = source.useCursor && source.lastRawId !== undefined
        ? `b${source.lastRawId}`
        : source.page
      try {
        const raw = await source.board.searchPosts(source.terms, source.filters, pagination, sourceBatchSize)
        source.page++
        if (raw.length) {
          source.lastRawId = raw[raw.length - 1].id
        }
        if (raw.length < sourceBatchSize) {
          source.exhausted = true
        }
        const kept = raw.filter((post) => {
          if (source.checkRatings && !source.checkRatings.includes(post.rating)) return false
          if (omitPictureless && !hasTileImage(post)) return false
          return true
        })
        for (const post of kept) {
          if (!postBoard(post) && !source.board.aggregate) tagPostBoard(post, source.board.key)
        }
        kept.sort((a, b) => postTime(b) - postTime(a))
        source.buffer.push(...kept)
        if (source.buffer.length > 0 || source.exhausted) return
      } catch (reason) {
        source.failed = true
        source.error = reason
        return
      }
    }
    // Exhausted skip budget without visible tiles.
    source.exhausted = true
  }

  function currentFailures(): string[] {
    const failed = sources.filter((s) => s.failed).map((s) => s.label)
    return [...initialFailures, ...failed]
  }

  function hasRemainingData(): boolean {
    return sources.some((s) => s.buffer.length > 0 || (!s.exhausted && !s.failed))
  }

  async function nextBatch(targetCount = 30): Promise<FeedBatch> {
    if (!sources.length) {
      return { posts: [], failures: initialFailures, ended: true }
    }

    const out: Post[] = []

    for (let round = 0; round < maxRefillRounds && out.length < targetCount; round++) {
      const needFill = sources.filter((s) => !s.exhausted && !s.failed && s.buffer.length === 0)
      if (needFill.length) {
        await Promise.all(needFill.map(fillSource))
      }

      // If every single source failed and nothing is buffered, surface the error.
      const anyUsable = sources.some((s) => s.buffer.length > 0 || (!s.failed && !s.exhausted))
      const allFailed = sources.length > 0 && sources.every((s) => s.failed && s.buffer.length === 0)
      if (allFailed && out.length === 0) {
        throw sources[0].error
      }

      // Compute chronological watermark: the newest "tail" among non-exhausted
      // sources. Posts older than this might still be beaten by an unfetched
      // page from that source.
      let watermark = -Infinity
      for (const s of sources) {
        if (!s.exhausted && !s.failed && s.buffer.length > 0) {
          const tail = postTime(s.buffer[s.buffer.length - 1])
          if (tail > watermark) watermark = tail
        }
      }

      let drained = false
      while (out.length < targetCount) {
        let bestIndex = -1
        let bestTime = -Infinity
        for (let i = 0; i < sources.length; i++) {
          const head = sources[i].buffer[0]
          if (!head) continue
          const t = postTime(head)
          if (t > bestTime) {
            bestTime = t
            bestIndex = i
          }
        }
        if (bestIndex === -1) break
        if (bestTime < watermark) {
          // Refill the source(s) holding back the watermark before emitting older posts.
          const blockers = sources.filter(
            (s) => !s.exhausted && !s.failed && s.buffer.length > 0 && postTime(s.buffer[s.buffer.length - 1]) >= watermark
          )
          if (!blockers.length) break
          await Promise.all(blockers.map(fillSource))
          // Recompute watermark and continue in the next round.
          drained = true
          break
        }
        const chosen = sources[bestIndex]
        const post = chosen.buffer.shift()!
        const key = feedPostKey(post, chosen.board.key)
        if (seen.has(key)) continue
        seen.add(key)
        out.push(post)
      }

      if (!drained && (!anyUsable || out.length >= targetCount || !sources.some((s) => !s.exhausted && !s.failed && s.buffer.length === 0))) {
        break
      }
    }

    return {
      posts: out,
      failures: currentFailures(),
      ended: !hasRemainingData()
    }
  }

  return { nextBatch }
}
