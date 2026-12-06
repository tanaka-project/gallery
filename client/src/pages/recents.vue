<route>
name: recents
meta:
  title: Recents
  nav:
    icon: page-recents
    order: 5
    authOnly: true
  requiresAuth: true
</route>

<script setup lang="ts">
import { computed, onActivated, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import {
  boardLabel, loadActivity, searchKey, searchLabel, searchLink, type Activity, type SavedSearch
} from '@/modules/activity'
import { albumItemKey, fetchPosts } from '@/modules/albums'
import { useGalleryLayout, type GalleryEntry } from '@/modules/galleryLayout'
import { returnedFromPost } from '@/modules/galleryNavigation'
import type { Post } from '@/modules/safebooru'
import { parseRatings, ratingOptions, searchSortOptions } from '@/modules/searchQuery'

defineOptions({ name: 'RecentsGallery' })

const auth = useAuthStore()
const router = useRouter()
const activity = ref<Activity>()
const posts = ref<Record<string, Post>>({})
const postsLoading = ref(false)
const error = ref('')
const retry = ref(0)
const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const { size, square, gap } = useGalleryLayout()
const viewedEntries = computed<GalleryEntry[]>(() => (activity.value?.posts ?? []).flatMap(({ board, postId }) => {
  const post = posts.value[albumItemKey({ board, postId })]
  return post ? [{ post, page: 1, board }] : []
}))

watch([() => auth.user?.id, retry], async ([id], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  activity.value = undefined
  posts.value = {}
  error.value = ''
  if (id === undefined) return
  try {
    const result = await loadActivity()
    if (!current) return
    activity.value = result
    postsLoading.value = true
    const loaded = await fetchPosts(result.posts.map((post) => ({ board: post.board, postId: post.postId })))
    if (current) posts.value = loaded.posts
  } catch (reason) {
    if (current) error.value = reason instanceof Error ? reason.message : 'Could not load your activity.'
  } finally {
    if (current) postsLoading.value = false
  }
}, { immediate: true })

// The page stays alive between visits. Coming back from a post opened here
// keeps the grid as it was, so the post returns into its tile instead of
// jumping to the front; any other visit picks up new activity in place.
let visited = false
onActivated(async () => {
  if (!visited || returnedFromPost(router) || !activity.value) {
    visited = true
    return
  }
  try {
    const result = await loadActivity()
    const missing = result.posts.filter((post) => !posts.value[albumItemKey(post)])
    const loaded = missing.length ? await fetchPosts(missing.map(({ board, postId }) => ({ board, postId }))) : { posts: {} }
    posts.value = { ...posts.value, ...loaded.posts }
    activity.value = result
  } catch {
    // Keep what is shown; the next visit tries again.
  }
})

function filtersLabel(search: SavedSearch) {
  const sort = searchSortOptions.find((option) => option.value === search.sort)?.label
  const ratings = parseRatings(search.rating)?.map((rating) => ratingOptions.find((option) => option.value === rating)?.label).join(' or ')
  return [sort, ratings, search.width && `width ≥ ${search.width}px`, search.height && `height ≥ ${search.height}px`].filter(Boolean).join(', ')
}
</script>

<template>
  <section class="page page-wide">
    <header class="page-header">
      <h1 class="page-title grad-type">Recents</h1>
    </header>
    <p v-if="error" class="notice notice-error" role="alert">
      {{ error }}
      <button type="button" class="button button-small" @click="retry++">Try again</button>
    </p>
    <p v-else-if="!activity" class="loading-state loading-state-initial" role="status"><Loader /> Loading your activity…</p>
    <div v-if="activity" class="recents">
      <section class="recent-searches" aria-labelledby="recent-searches">
        <h2 id="recent-searches" class="section-title">Searches</h2>
        <p v-if="!activity.searches.length" class="notice">No recent searches.</p>
        <ul v-else class="list">
          <li v-for="search in activity.searches" :key="searchKey(search)" class="list-row">
            <RouterLink class="list-main" :to="searchLink(search)">
              <span class="list-title">{{ searchLabel(search) }}</span>
              <small class="list-meta">{{ [boardLabel(search.board), filtersLabel(search)].filter(Boolean).join(' · ') }}</small>
              <time v-if="search.seenAt" class="list-meta" :datetime="search.seenAt">{{ formatter.format(new Date(search.seenAt)) }}</time>
            </RouterLink>
          </li>
        </ul>
      </section>
      <section class="recent-posts" aria-labelledby="recent-posts">
        <div class="page-title-row">
          <h2 id="recent-posts" class="section-title">Viewed posts</h2>
          <GalleryOptions />
        </div>
        <p v-if="!activity.posts.length" class="notice">No viewed posts.</p>
        <p v-else-if="postsLoading" class="loading-state" role="status"><Loader /> Loading posts…</p>
        <PostList
          v-else-if="viewedEntries.length"
          v-model:size="size"
          v-model:square="square"
          :entries="viewedEntries"
          :gap="gap"
          label="Viewed posts"
        />
        <p v-else class="notice">These posts could not be loaded.</p>
      </section>
    </div>
  </section>
</template>

<style scoped>
.recents {
  --tile-radius: var(--radius-s);
  --tile-frame: inset 0 0 0 1px hsl(0deg 0% 100% / 9%);
  --tile-lift: -4px;
  --tile-lift-scale: 1.75;
  --tile-lift-shadow: hsl(226deg 40% 3% / 85%);
  display: grid;
  gap: 1.75rem;
}

.recent-searches .list-main time {
  font-size: 0.72rem;
}

@media (min-width: 900px) {
  .recents {
    grid-template-columns: minmax(16rem, 21rem) minmax(0, 1fr);
    align-items: start;
  }

  .recent-searches {
    position: sticky;
    top: calc(var(--header-height, 4rem) + 1rem);
  }
}
</style>
