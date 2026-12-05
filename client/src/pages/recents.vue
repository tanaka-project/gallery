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
import { mediaReferrer } from '@/modules/preferences'
import { ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import {
  activityPostLink, boardLabel, loadActivity, searchKey, searchLabel, searchLink, type Activity, type SavedSearch
} from '@/modules/activity'
import { albumItemKey, fetchPosts } from '@/modules/albums'
import { blurExplicit, blurred, thumbnail, thumbnailFallback } from '@/modules/preferences'
import type { Post } from '@/modules/safebooru'
import { parseRatings, ratingOptions, searchSortOptions } from '@/modules/searchQuery'

const auth = useAuthStore()
const activity = ref<Activity>()
const posts = ref<Record<string, Post>>({})
const postsLoading = ref(false)
const error = ref('')
const retry = ref(0)
const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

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

function filtersLabel(search: SavedSearch) {
  const sort = searchSortOptions.find((option) => option.value === search.sort)?.label
  const ratings = parseRatings(search.rating)?.map((rating) => ratingOptions.find((option) => option.value === rating)?.label).join(' or ')
  return [sort, ratings, search.width && `width ≥ ${search.width}px`, search.height && `height ≥ ${search.height}px`].filter(Boolean).join(', ')
}

function viewed(board: string, postId: number) {
  return posts.value[albumItemKey({ board, postId })]
}
</script>

<template>
  <section class="page page-wide">
    <header class="page-header recents-header">
      <div>
        <h1 class="page-title grad-type">Recents</h1>
        <p class="page-subtitle">Searches and posts you opened while signed in.</p>
      </div>
      <label class="check">
        <input v-model="blurExplicit" type="checkbox">
        Blur explicit previews
      </label>
    </header>
    <p v-if="error" class="notice notice-error" role="alert">
      {{ error }}
      <button type="button" class="button button-small" @click="retry++">Try again</button>
    </p>
    <p v-else-if="!activity" class="notice" role="status">Loading your activity…</p>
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
        <h2 id="recent-posts" class="section-title">Viewed posts</h2>
        <p v-if="!activity.posts.length" class="notice">No viewed posts.</p>
        <ul v-else class="viewed-grid">
          <li v-for="post in activity.posts" :key="`${post.board}:${post.postId}`">
            <RouterLink
              class="viewed-post"
              :to="activityPostLink(post)"
              :title="post.seenAt ? `${boardLabel(post.board)} · ${formatter.format(new Date(post.seenAt))}` : boardLabel(post.board)"
              :aria-label="`${boardLabel(post.board)} post #${post.postId}`"
            >
              <img
                v-if="viewed(post.board, post.postId) && thumbnail(viewed(post.board, post.postId), 'medium')"
                :src="thumbnail(viewed(post.board, post.postId), 'medium')"
                :class="{ blurred: blurred(viewed(post.board, post.postId)) }"
                alt=""
                loading="lazy"
                :referrerpolicy="mediaReferrer(thumbnail(viewed(post.board, post.postId), 'medium'))"
                @error="thumbnailFallback(viewed(post.board, post.postId))($event)"
              >
              <span v-else class="viewed-placeholder" :class="{ pulse: postsLoading }">{{ postsLoading ? '' : `#${post.postId}` }}</span>
            </RouterLink>
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>

<style scoped>
.recents-header {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  justify-content: space-between;
  gap: 0.5rem 1.5rem;
}

.recents {
  display: grid;
  gap: 1.75rem;
}

.recent-searches .list-main time {
  font-size: 0.72rem;
}

.viewed-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 8.5rem), 1fr));
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.viewed-post {
  display: block;
  overflow: hidden;
  aspect-ratio: 1;
  border-radius: var(--radius-s);
  background: hsl(var(--surface));
}

.viewed-post img,
.viewed-placeholder {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  object-fit: cover;
  color: hsl(var(--text-muted));
  font-size: 0.8rem;
  transition: transform 200ms, filter 200ms;
}

.viewed-post:hover img {
  transform: scale(1.04);
}

.blurred {
  filter: blur(12px);
}

.viewed-post:hover .blurred,
.viewed-post:focus-visible .blurred {
  filter: none;
}

.pulse {
  animation: recents-pulse 1.2s ease-in-out infinite alternate;
}

@keyframes recents-pulse {
  to { opacity: 0.45; }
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

@media (prefers-reduced-motion: reduce) {
  .pulse { animation: none; }
}
</style>
