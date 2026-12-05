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
  <section class="recents">
    <h1>Recents</h1>
    <p v-if="error" role="alert">{{ error }} <button type="button" @click="retry++">Try again</button></p>
    <p v-else-if="!activity" role="status">Loading your activity…</p>
    <template v-if="activity">
      <section>
        <h2>Pinned searches</h2>
        <p v-if="!activity.pinned.length">No pinned searches.</p>
        <ul v-else>
          <li v-for="search in activity.pinned" :key="searchKey(search)">
            <RouterLink :to="searchLink(search)">{{ searchLabel(search) }}</RouterLink>
            <small>{{ [boardLabel(search.board), filtersLabel(search)].filter(Boolean).join(' · ') }}</small>
            <button type="button" :disabled="busy" @click="unpin(search)">Unpin</button>
          </li>
        </ul>
      </section>
      <section>
        <h2>Recent searches</h2>
        <p v-if="!activity.searches.length">No recent searches.</p>
        <ul v-else>
          <li v-for="search in activity.searches" :key="searchKey(search)">
            <RouterLink :to="searchLink(search)">{{ searchLabel(search) }}</RouterLink>
            <small>{{ [boardLabel(search.board), filtersLabel(search)].filter(Boolean).join(' · ') }}</small>
            <time v-if="search.seenAt" :datetime="search.seenAt">{{ formatter.format(new Date(search.seenAt)) }}</time>
          </li>
        </ul>
      </section>
      <section>
        <h2>Viewed posts</h2>
        <p v-if="!activity.posts.length">No viewed posts.</p>
        <ul v-else>
          <li v-for="post in activity.posts" :key="`${post.board}:${post.postId}`">
            <RouterLink :to="activityPostLink(post)">{{ boardLabel(post.board) }} #{{ post.postId }}</RouterLink>
            <time v-if="post.seenAt" :datetime="post.seenAt">{{ formatter.format(new Date(post.seenAt)) }}</time>
          </li>
        </ul>
      </section>
    </template>
  </section>
</template>

<style scoped>
.recents {
  margin-inline: auto;
  max-width: 44rem;
  padding: 1rem;
}
.recents ul {
  padding: 0;
  list-style: none;
}
.recents li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
  padding-block: 0.4rem;
}
.recents time {
  font-size: 0.8rem;
}
</style>
