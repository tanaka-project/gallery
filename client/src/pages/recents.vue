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
import { searchSortOptions } from '@/modules/searchQuery'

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
  return [sort, search.width && `width ≥ ${search.width}px`, search.height && `height ≥ ${search.height}px`].filter(Boolean).join(', ')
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
        <ul v-else class="activity-list">
          <li v-for="search in activity.pinned" :key="searchKey(search)" class="activity-row">
            <RouterLink class="activity-main" :to="searchLink(search)">
              <span class="activity-title">{{ searchLabel(search) }}</span>
              <small>{{ [boardLabel(search.board), filtersLabel(search)].filter(Boolean).join(' · ') }}</small>
            </RouterLink>
            <button type="button" class="button button-small button-quiet" :disabled="busy" @click="unpin(search)">Unpin</button>
          </li>
        </ul>
      </section>
      <section>
        <h2 class="section-title">Recent searches</h2>
        <p v-if="!activity.searches.length" class="notice">No recent searches.</p>
        <ul v-else class="activity-list">
          <li v-for="search in activity.searches" :key="searchKey(search)" class="activity-row">
            <RouterLink class="activity-main" :to="searchLink(search)">
              <span class="activity-title">{{ searchLabel(search) }}</span>
              <small>{{ [boardLabel(search.board), filtersLabel(search)].filter(Boolean).join(' · ') }}</small>
            </RouterLink>
            <time v-if="search.seenAt" :datetime="search.seenAt">{{ formatter.format(new Date(search.seenAt)) }}</time>
          </li>
        </ul>
      </section>
      <section>
        <h2 class="section-title">Viewed posts</h2>
        <p v-if="!activity.posts.length" class="notice">No viewed posts.</p>
        <ul v-else class="activity-list">
          <li v-for="post in activity.posts" :key="`${post.board}:${post.postId}`" class="activity-row">
            <RouterLink class="activity-main" :to="activityPostLink(post)">
              <span class="activity-title">Post #{{ post.postId }}</span>
              <small>{{ boardLabel(post.board) }}</small>
            </RouterLink>
            <time v-if="post.seenAt" :datetime="post.seenAt">{{ formatter.format(new Date(post.seenAt)) }}</time>
          </li>
        </ul>
      </section>
    </template>
  </section>
</template>

<style scoped>
.activity-list {
  display: grid;
  margin: 0;
  padding: 0.35rem;
  list-style: none;
  border-radius: var(--radius-m);
  background: hsl(var(--surface));
}

.activity-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding-inline-end: 0.6rem;
  border-radius: var(--radius-s);
}

.activity-row + .activity-row {
  box-shadow: 0 -1px 0 hsl(var(--line));
}

.activity-row:hover {
  background: hsl(var(--neutral-light) / 5%);
}

.activity-main {
  display: grid;
  flex: 1;
  gap: 0.1rem;
  min-width: 0;
  padding: 0.7rem 0.75rem;
  color: inherit;
  text-decoration: none;
}

.activity-title {
  overflow: hidden;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.activity-main small,
.activity-row time {
  color: hsl(var(--text-muted));
  font-size: 0.78rem;
}

.activity-row time {
  flex: none;
  text-align: end;
}
</style>
