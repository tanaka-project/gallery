<route>
name: favorites
meta:
  title: Favorites
  nav:
    icon: page-favorites
    order: 4
    authOnly: true
  requiresAuth: true
</route>

<script setup lang="ts">
import { useAppearanceControl } from '@/modules/galleryLayout'
import { computed, inject, onActivated, onDeactivated, ref, watch } from 'vue'
import { isMobileKey } from '@/types/symbols'
import { savedResults } from '@/modules/galleryResults'
import { useRoute } from 'vue-router'
import type { AlbumItem } from '@/modules/albums'
import { syncRecentFavorites } from '@/modules/boardAccounts'
import { boards } from '@/modules/boards'
import { isNetworkFailure } from '@/modules/tanakaApi'
import { offlineStatus } from '@/modules/offlineStatus'
import { favoritesList, mirror } from '@/modules/accountMirror'
import { storedPosts } from '@/modules/postCache'
import { rememberTagCategory } from '@/modules/tagCategories'
import {
  favoriteSearchFrom, favoriteSearchQuery, favoritesScope, indexSavedPosts, isFiltered, matchesOnDevice, searchFavorites, tagIndex
} from '@/modules/favoriteSearch'
import { vaultState } from '@/modules/vault'

defineOptions({ name: 'FavoritesGallery' })

const route = useRoute()
const mobile = inject(isMobileKey)
// The page stays alive while a post from it is open; its search follows the
// address only while the address is its own.
const query = ref(route.query)
watch(() => route.name === 'favorites' ? route.query : undefined, (next) => { if (next) query.value = next })
const search = computed(() => favoriteSearchFrom(query.value))
const filtered = computed(() => isFiltered(search.value))
const searchKey = computed(() => JSON.stringify(favoriteSearchQuery(search.value)))
const items = ref<AlbumItem[]>()
// The grid starts over at the top when another search's list arrives.
const itemsKey = ref('')
const itemsSearch = ref(search.value)
function acceptSearch() {
  itemsKey.value = searchKey.value
  itemsSearch.value = search.value
}
const error = ref('')
// Nothing saved on this device yet, and the server is out of reach.
const waiting = ref(false)
// Offline, a search runs over the posts this device still has.
const onDevice = ref(false)
// Favorites whose tags Tanaka has not read yet; a search cannot find them.
const untagged = ref(0)
let generation = 0

// Offline, or while writes wait to be sent, the list comes from this device's
// copy, which already holds those writes.
async function load() {
  const current = ++generation
  error.value = ''
  waiting.value = false
  if (!offlineStatus.online || offlineStatus.pending > 0) {
    await fromDevice(current)
    return
  }
  // Show the local mirror immediately while the server search is in flight.
  if (!items.value && !filtered.value && (mirror.favoritesComplete || mirror.favorites.size > 0)) {
    acceptSearch()
    items.value = favoritesList()
  }
  try {
    const result = await searchFavorites(search.value)
    if (current !== generation) return
    onDevice.value = false
    acceptSearch()
    items.value = result.items
    savedResults.value = { scope: favoritesScope, key: searchKey.value, facets: result.facets, boards: result.boards }
    untagged.value = result.waiting
    for (const category of ['artist', 'copyright', 'character', 'general'] as const) {
      const id = { artist: 1, copyright: 3, character: 4, general: 0 }[category]
      for (const facet of result.facets[category]) rememberTagCategory(facet.tag, id)
    }
    if (result.waiting > 0) void indexSavedPosts()
  } catch (reason) {
    if (current !== generation) return
    if (!isNetworkFailure(reason)) error.value = reason instanceof Error ? reason.message : 'Could not load your favorites.'
    else await fromDevice(current)
  }
}

async function fromDevice(current: number) {
  const list: AlbumItem[] = favoritesList()
  savedResults.value = undefined
  if (isFiltered({ ...search.value, sort: 'newest' }) || search.value.sort === 'posted') {
    const posts = await storedPosts(list)
    if (current !== generation) return
    acceptSearch()
    const matches = list.filter((item) => {
      const post = posts.get(`${item.board}:${item.postId}`)
      return post && matchesOnDevice(item.board, post, search.value)
    })
    if (search.value.sort === 'oldest') matches.reverse()
    if (search.value.sort === 'posted') {
      const posted = (item: AlbumItem) => Date.parse(posts.get(item.board + ':' + item.postId)?.createdAt ?? '')
      for (const item of matches) item.timelineAt = posted(item)
      matches.sort((a, b) => (b.timelineAt || 0) - (a.timelineAt || 0))
    }
    items.value = matches
    onDevice.value = true
  } else {
    acceptSearch()
    items.value = search.value.sort === 'oldest' ? list.reverse() : list
    onDevice.value = false
  }
  waiting.value = !mirror.favoritesComplete && !list.length
}

// Loads on the first visit and again on every return, as a favorite may
// have changed on the post. The grid keeps its tiles until the list arrives.
let active = false
onActivated(() => {
  active = true
  void load()
})
onDeactivated(() => { active = false })
watch(searchKey, () => { if (active) void load() })

// Back online, a list that could not load tries again on its own.
watch(() => offlineStatus.online, (online) => { if (online && (waiting.value || onDevice.value)) void load() })

// Favorites whose tags arrived while the page was open may now match its
// search, and the common tags change with them.
watch(() => tagIndex.running, (running, was) => { if (was && !running && active) void load() })

// Picks up favorites added on a board's own site. The board list and the
// vault load in the background, so this waits for both.
watch(
  () => vaultState.value === 'unlocked' && boards.value.some((board) => board.account?.syncFavorites),
  async (ready) => {
    if (ready && await syncRecentFavorites().catch(() => 0)) await load()
  },
  { immediate: true }
)

// The header (or the phone's corner) shows the grid's appearance control.
useAppearanceControl()
</script>

<template>
  <!-- As the gallery: the search panel in a column on the desktop; on the
       phone the pill opens it. -->
  <section :class="mobile ? 'page page-wide' : 'gallery'">
    <header v-if="mobile" class="page-header">
      <div class="page-title-row">
        <h1 class="page-title grad-type">Favorites</h1>
      </div>
    </header>
    <template v-else>
      <h1 class="visually-hidden">Favorites</h1>
      <aside id="gallery-settings" class="gallery-column" aria-label="Search">
        <SearchPanel column />
      </aside>
    </template>
    <div class="gallery-results favorites-results">
      <UntaggedNotice v-if="(untagged > 0 || (tagIndex.running && tagIndex.favorites > 0)) && !onDevice && items" :count="untagged" kind="favorite" :filtered="filtered" />
      <p v-if="onDevice" class="notice" role="status">Offline, the search covers only favorites this device has seen recently.</p>
      <OfflineNotice v-if="waiting" :state="offlineStatus.online ? 'unreachable' : 'offline'">
        Your favorites will appear when you’re back online.
        <template v-if="offlineStatus.online" #actions>
          <button type="button" class="button button-m" @click="load">Try again</button>
        </template>
      </OfflineNotice>
      <p v-else-if="error" class="notice notice-error" role="alert">
        {{ error }}
        <button type="button" class="button button-m" @click="load">Try again</button>
      </p>
      <AlbumItems
        v-else-if="items"
        :key="itemsKey"
        :favorites="{ key: itemsKey, search: itemsSearch }"
        :items="items"
        :empty="filtered ? 'Tanaka couldn’t find anything.' : 'Tanaka is still waiting for your first favorite!'"
      >
        <template v-if="filtered && search.tags.length > 1" #empty><p>Maybe one fewer tag?</p></template>
      </AlbumItems>
      <p v-else class="loading-state loading-state-initial" role="status"><Loader /> Loading favorites…</p>
    </div>
  </section>
</template>

<style scoped>
.favorites-results > .notice { margin: 0 0 var(--space-3); }
</style>
