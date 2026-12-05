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
import { ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import {
  activityPostLink, boardLabel, loadActivity, searchKey, searchLabel, searchLink, setPinned, type Activity, type SavedSearch
} from '@/modules/activity'
import { parseRatings, ratingOptions, searchSortOptions } from '@/modules/searchQuery'

const auth = useAuthStore()
const activity = ref<Activity>()
const error = ref('')
const retry = ref(0)
const busy = ref(false)
const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

watch([() => auth.user?.id, retry], async ([id], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  activity.value = undefined
  error.value = ''
  if (id === undefined) return
  try {
    const result = await loadActivity()
    if (current) activity.value = result
  } catch (reason) {
    if (current) error.value = reason instanceof Error ? reason.message : 'Could not load your activity.'
  }
}, { immediate: true })

function filtersLabel(search: SavedSearch) {
  const sort = searchSortOptions.find((option) => option.value === search.sort)?.label
  const ratings = parseRatings(search.rating)?.map((rating) => ratingOptions.find((option) => option.value === rating)?.label).join(' or ')
  return [sort, ratings, search.width && `width ≥ ${search.width}px`, search.height && `height ≥ ${search.height}px`].filter(Boolean).join(', ')
}

async function unpin(search: SavedSearch) {
  const snapshot = activity.value
  if (!snapshot) return
  busy.value = true
  error.value = ''
  try {
    await setPinned(search, false, auth.csrfToken)
    if (activity.value === snapshot) snapshot.pinned = snapshot.pinned.filter((pin) => searchKey(pin) !== searchKey(search))
  } catch (reason) {
    if (activity.value === snapshot) error.value = reason instanceof Error ? reason.message : 'Could not unpin the search.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="page">
    <header class="page-header">
      <h1 class="page-title grad-type">Recents</h1>
      <p class="page-subtitle">Searches and posts you opened while signed in.</p>
    </header>
    <p v-if="error" class="notice notice-error" role="alert">
      {{ error }}
      <button type="button" class="button button-small" @click="retry++">Try again</button>
    </p>
    <p v-else-if="!activity" class="notice" role="status">Loading your activity…</p>
    <template v-if="activity">
      <section>
        <h2 class="section-title">Pinned searches</h2>
        <p v-if="!activity.pinned.length" class="notice">Nothing pinned yet. Pin a search from the gallery layout menu.</p>
        <ul v-else class="list">
          <li v-for="search in activity.pinned" :key="searchKey(search)" class="list-row">
            <RouterLink class="list-main" :to="searchLink(search)">
              <span class="list-title">{{ searchLabel(search) }}</span>
              <small class="list-meta">{{ [boardLabel(search.board), filtersLabel(search)].filter(Boolean).join(' · ') }}</small>
            </RouterLink>
            <button type="button" class="button button-small button-quiet" :disabled="busy" @click="unpin(search)">Unpin</button>
          </li>
        </ul>
      </section>
      <section>
        <h2 class="section-title">Recent searches</h2>
        <p v-if="!activity.searches.length" class="notice">No recent searches.</p>
        <ul v-else class="list">
          <li v-for="search in activity.searches" :key="searchKey(search)" class="list-row">
            <RouterLink class="list-main" :to="searchLink(search)">
              <span class="list-title">{{ searchLabel(search) }}</span>
              <small class="list-meta">{{ [boardLabel(search.board), filtersLabel(search)].filter(Boolean).join(' · ') }}</small>
            </RouterLink>
            <time v-if="search.seenAt" :datetime="search.seenAt">{{ formatter.format(new Date(search.seenAt)) }}</time>
          </li>
        </ul>
      </section>
      <section>
        <h2 class="section-title">Viewed posts</h2>
        <p v-if="!activity.posts.length" class="notice">No viewed posts.</p>
        <ul v-else class="list">
          <li v-for="post in activity.posts" :key="`${post.board}:${post.postId}`" class="list-row">
            <RouterLink class="list-main" :to="activityPostLink(post)">
              <span class="list-title">Post #{{ post.postId }}</span>
              <small class="list-meta">{{ boardLabel(post.board) }}</small>
            </RouterLink>
            <time v-if="post.seenAt" :datetime="post.seenAt">{{ formatter.format(new Date(post.seenAt)) }}</time>
          </li>
        </ul>
      </section>
    </template>
  </section>
</template>

<style scoped>
.list-row time {
  flex: none;
  color: hsl(var(--text-muted));
  font-size: 0.78rem;
  text-align: end;
}
</style>
