<route>
name: feed
meta:
  title: Feed
  requiresAuth: true
</route>

<script setup lang="ts">
import { BoardHttpError, BoardNetworkError } from 'zen-bridge'
import { computed, inject, nextTick, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { accountHint, boards } from '@/modules/boards'
import { createFeedSession, feedQueryFor, feedRatingsFromQuery, isFeedEligible } from '@/modules/feed'
import { useAppearanceControl, useGalleryLayout, type GalleryEntry } from '@/modules/galleryLayout'
import { usePinnedSearch } from '@/modules/pinnedSearch'
import { hidePictureless } from '@/modules/preferences'
import { ratingOptions, type SearchRating } from '@/modules/searchQuery'
import { requestUnlock } from '@/modules/vault'
import { Mode, useUiStore } from '@/stores/ui'
import { isMobileKey } from '@/types/symbols'

defineOptions({ name: 'FeedGallery' })

const route = useRoute()
const router = useRouter()
const uiState = useUiStore()
const mobile = inject(isMobileKey)
const pins = usePinnedSearch()
const { size: previewSize, square: cropped, gap } = useGalleryLayout()

const allRatings = ratingOptions.map((option) => option.value) as SearchRating[]
const entries = shallowRef<GalleryEntry[]>([])
const failures = shallowRef<string[]>([])
const loading = ref<'initial' | 'more' | false>(false)
const ended = ref(false)
const error = ref('')
const errorNetwork = ref(false)
const errorAction = ref<'unlock' | 'connect'>()

const ratings = computed(() => feedRatingsFromQuery(route.query))
const hasRatingFilter = computed(() => Boolean(ratings.value))
const activeRatings = computed<SearchRating[]>({
  get: () => ratings.value ?? [...allRatings],
  set: (next) => {
    void router.replace({ name: 'feed', query: feedQueryFor(next) })
  }
})

function resetRatings() {
  void router.replace({ name: 'feed', query: { rating: undefined } })
}

const activePins = computed(() => pins.list.value.filter((pin) => pin.inFeed !== false && isFeedEligible(pin)))

const signature = computed(() => JSON.stringify([
  [...activePins.value]
    .sort((a, b) => a.id - b.id)
    .map((pin) => [pin.id, pin.board, pin.tags, pin.rating]),
  ratings.value ?? null,
  hidePictureless.value,
  boards.value.map((item) => item.key)
]))

let generation = 0
let loadedSignature = ''
let retryVersion = -1
let session: ReturnType<typeof createFeedSession> | undefined

function begin() {
  generation++
  entries.value = []
  failures.value = []
  ended.value = false
  error.value = ''
  errorNetwork.value = false
  errorAction.value = undefined
  loading.value = false
  if (!activePins.value.length) {
    session = undefined
    ended.value = true
    return
  }
  session = createFeedSession(activePins.value, ratings.value, hidePictureless.value)
  void load('initial')
}

async function load(direction: 'initial' | 'more') {
  if (!session || loading.value || error.value || (direction === 'more' && ended.value)) return
  const ticket = generation
  loading.value = direction
  try {
    const batch = await session.nextBatch(30)
    if (ticket !== generation) return
    failures.value = batch.failures
    if (batch.posts.length) {
      const page = direction === 'initial' ? 1 : (entries.value[entries.value.length - 1]?.page ?? 1) + 1
      entries.value = [...entries.value, ...batch.posts.map((post) => ({ post, page }))]
    }
    ended.value = batch.ended || (!batch.posts.length && direction === 'more')
  } catch (reason) {
    if (ticket !== generation) return
    errorAction.value = accountHint(reason)
    errorNetwork.value = reason instanceof BoardNetworkError
    const response = reason instanceof BoardHttpError ? reason : undefined
    const data = response?.data
    const message = data && typeof data === 'object' && 'message' in data ? data.message : undefined
    error.value = response && response.status >= 400 && response.status < 500 && typeof message === 'string'
      ? message
      : 'Could not load posts for your Feed.'
  } finally {
    if (ticket === generation) loading.value = false
  }
}

watch(
  [() => route.name, signature, () => pins.loaded.value, () => uiState.postsRequestVersion],
  ([name, key, pinsReady, retry], previous) => {
    if (name !== 'feed' || !pinsReady) return
    if (key === loadedSignature && retry === retryVersion && entries.value.length && previous?.[0] !== 'feed') {
      return
    }
    loadedSignature = key
    retryVersion = retry
    window.scrollTo(0, 0)
    begin()
  },
  { immediate: true }
)

async function unlockAndRetry() {
  if (await requestUnlock()) uiState.retryPosts()
}

const loadMoreButton = ref<HTMLButtonElement>()
const postList = ref<{ focusIndex: (index: number) => void }>()
let resumeAt: number | undefined
watch(loading, (now, before) => {
  if (now === 'more' && loadMoreButton.value && document.activeElement === loadMoreButton.value) resumeAt = entries.value.length
  if (!now && before === 'more' && resumeAt !== undefined) {
    const index = resumeAt
    resumeAt = undefined
    void nextTick(() => postList.value?.focusIndex(index))
  }
}, { flush: 'pre' })

useAppearanceControl()
</script>

<template>
  <section :class="mobile ? 'page page-wide feed-page' : 'gallery'">
    <header v-if="mobile" class="page-header feed-header">
      <h1 class="page-title grad-type">Feed</h1>
      <div v-if="activePins.length" class="feed-controls">
        <button v-if="hasRatingFilter" type="button" class="button button-quiet button-s" @click="resetRatings">Reset</button>
        <RatingStrip v-model="activeRatings" kind="include" hide-caption class="feed-ratings" />
      </div>
    </header>
    <template v-else>
      <h1 class="visually-hidden">Feed</h1>
      <div class="gallery-column-spacer" aria-hidden="true" />
    </template>

    <div class="gallery-results">
      <p v-if="failures.length && entries.length" class="notice everywhere-notice" role="status">
        Not loaded: {{ failures.join(', ') }}
      </p>
      <PostList
        v-if="entries.length"
        ref="postList"
        :edge-to-edge="mobile"
        v-model:size="previewSize"
        v-model:square="cropped"
        :entries="entries"
        board=""
        :gap="gap"
        :start="true"
        :complete="ended"
        :paged="true"
        @more="load('more')"
      />
      <LoaderStatus
        v-if="!pins.loaded.value || loading || (error && errorNetwork && !entries.length)"
        class="gallery-feedback"
        :class="{ 'gallery-feedback-initial': !entries.length }"
        :failed="!loading && pins.loaded.value"
        :message="loading === 'more' ? 'Loading more posts…' : !pins.loaded.value || loading ? 'Loading your feed…' : error"
      >
        <button v-if="!loading && pins.loaded.value" type="button" class="button button-primary" @click="uiState.retryPosts">Try again</button>
      </LoaderStatus>
      <Oops v-else-if="error && !entries.length" class="gallery-feedback gallery-feedback-initial" :message="error" role="alert">
        <button type="button" class="button button-primary" @click="uiState.retryPosts">Try again</button>
        <button v-if="errorAction === 'unlock'" type="button" class="button button-primary" @click="unlockAndRetry">Unlock board accounts</button>
        <RouterLink v-else-if="errorAction === 'connect'" class="button button-primary" :to="{ name: 'profile/preference', hash: '#boards' }">Connect an account</RouterLink>
      </Oops>
      <div v-else-if="error" class="gallery-feedback" role="alert">
        <p>{{ error }}</p>
        <button type="button" class="button button-primary" @click="uiState.retryPosts">Try again</button>
      </div>
      <div v-else-if="!activePins.length" class="gallery-feedback gallery-feedback-initial empty-state" role="status">
        <Icon name="mode-pin" />
        <h2>Your feed is empty.</h2>
        <p>Pin a search in the gallery or turn on a pin in Pins to see new posts here.</p>
        <div class="empty-actions">
          <RouterLink class="button button-primary" :to="{ name: 'posts' }">Browse posts</RouterLink>
          <button v-if="mobile" type="button" class="button button-tonal" @click="uiState.mode = Mode.Home">Open Pins</button>
        </div>
      </div>
      <div v-else-if="!entries.length" class="gallery-feedback empty-state" role="status">
        <Icon name="page-posts" />
        <h2>Tanaka couldn’t find anything.</h2>
        <p v-if="hasRatingFilter">Try allowing more ratings above.</p>
      </div>
      <div v-else-if="!ended" class="gallery-feedback">
        <button ref="loadMoreButton" type="button" class="button" @click="load('more')">Load more</button>
      </div>
      <div v-else class="gallery-feedback gallery-end">
        <svg class="continued" viewBox="0 0 482 112" role="img" aria-label="End of results"
          fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 58 16 44 31 30 55 4 57 4 57 31 Q161 32 236 31.5 L390 31 Q392 60 390 85 L322 86 177 85.5 57 86 57 109 40 95Z" />
          <path stroke-width="2.7" d="M402 31 428 84 401 86Z M412 29 446 30 444 85 441 85Z M452 30 479 30 452 83Z" />
          <g stroke-width="3.8">
            <path d="M89 50 102 48 112 49 M101 49 Q99 59 100 70 M119 56 C109 54 109 69 117 67 S127 65 124 59 Q122 55 118 56" />
            <path d="M142 48 Q140 65 142 72 C154 74 162 62 142 59 C155 60 155 47 142 48
              M158 66 C179 67 168 53 161 61 C154 69 160 76 173 72" />
            <path d="M207 49 C198 48 190 61 197 68 Q201 73 210 68
              M224 59 C218 54 212 69 221 69 C228 69 228 60 222 58
              M232 59 233 68 Q239 54 242 67
              M255 46 Q253 57 256 67 L263 70 M250 55 263 54
              M272 50 272 52 M272 59 270 69
              M282 57 281 69 Q287 58 292 61 L292 68
              M301 58 Q299 72 308 68 Q313 66 313 56
              M321 61 C343 66 327 45 320 60 Q317 74 334 67
              M354 61 C346 53 334 66 343 69 Q351 72 355 60 L360 42 Q352 63 356 72" />
          </g>
        </svg>
      </div>
    </div>
  </section>
</template>

<style scoped>
.feed-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}
.feed-controls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  max-width: 100%;
}
.feed-ratings {
  flex: 0 1 14rem;
  width: 14rem;
  max-width: 100%;
}
.gallery-feedback {
  display: grid;
  justify-items: center;
  gap: var(--space-1);
  padding: 1.25rem;
  color: hsl(var(--text-muted));
  font-size: var(--type-body);
  text-align: center;
}
.gallery-end { justify-items: start; padding-inline: 0; }
.continued {
  width: min(100%, 16rem);
  color: hsl(var(--line));
}
.gallery-feedback p { margin: 0; max-width: 30rem; }
.empty-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
.gallery-feedback-initial { min-height: 50svh; align-content: center; }
.gallery-feedback .loader { --loader-size: 1.75rem; color: hsl(var(--primary-light)); }
.gallery-feedback-initial .loader { --loader-size: 3.5rem; }
@media (max-width: 1024px) {
  .feed-page { padding-inline: var(--space-3); }
}
</style>
