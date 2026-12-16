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
import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { AlbumItem } from '@/modules/albums'
import { syncRecentFavorites } from '@/modules/boardAccounts'
import { boards } from '@/modules/boards'
import { isNetworkFailure } from '@/modules/tanakaApi'
import { offlineStatus } from '@/modules/offlineStatus'
import { favoritesList, mirror } from '@/modules/accountMirror'
import { storedPosts } from '@/modules/postCache'
import { rememberTagCategory } from '@/modules/tagCategories'
import {
  favoriteSearchFrom, favoriteSearchQuery, indexFavorites, isFiltered, matchesOnDevice, searchFavorites, tagIndex,
  type FavoriteFacets, type FavoriteSearch, type FavoriteSearchResult
} from '@/modules/favoriteSearch'
import { vaultState } from '@/modules/vault'

defineOptions({ name: 'FavoritesGallery' })

const route = useRoute()
const router = useRouter()
const search = computed(() => favoriteSearchFrom(route.query))
const filtered = computed(() => isFiltered(search.value))
const searchKey = computed(() => JSON.stringify(favoriteSearchQuery(search.value)))
const items = ref<AlbumItem[]>()
// The grid starts over at the top when another search's list arrives.
const itemsKey = ref('')
const facets = ref<FavoriteFacets>()
const boardCounts = ref<FavoriteSearchResult['boards']>([])
const error = ref('')
// Nothing saved on this device yet, and the server is out of reach.
const waiting = ref(false)
// Offline, a search runs over the posts this device still has.
const onDevice = ref(false)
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
  try {
    const result = await searchFavorites(search.value)
    if (current !== generation) return
    onDevice.value = false
    itemsKey.value = searchKey.value
    items.value = result.items
    facets.value = result.facets
    boardCounts.value = result.boards
    tagIndex.waiting = result.waiting
    for (const category of ['artist', 'copyright', 'character', 'general'] as const) {
      const id = { artist: 1, copyright: 3, character: 4, general: 0 }[category]
      for (const facet of result.facets[category]) rememberTagCategory(facet.tag, id)
    }
    if (result.waiting > 0) void indexFavorites()
  } catch (reason) {
    if (current !== generation) return
    if (!isNetworkFailure(reason)) error.value = reason instanceof Error ? reason.message : 'Could not load your favorites.'
    else await fromDevice(current)
  }
}

async function fromDevice(current: number) {
  const list = favoritesList()
  facets.value = undefined
  boardCounts.value = []
  if (filtered.value) {
    const posts = await storedPosts(list)
    if (current !== generation) return
    itemsKey.value = searchKey.value
    items.value = list.filter((item) => {
      const post = posts.get(`${item.board}:${item.postId}`)
      return post && matchesOnDevice(item.board, post, search.value)
    })
    onDevice.value = true
  } else {
    itemsKey.value = searchKey.value
    items.value = list
    onDevice.value = false
  }
  waiting.value = !mirror.favoritesComplete && !list.length
}

function change(next: FavoriteSearch) {
  void router.push({ name: 'favorites', query: favoriteSearchQuery(next) })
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
</script>

<template>
  <section class="page page-wide">
    <header class="page-header">
      <div class="page-title-row">
        <h1 class="page-title grad-type">Favorites</h1>
        <GalleryOptions />
      </div>
    </header>
    <FavoriteFilters v-if="items && !error" :search="search" :facets="facets" :boards="boardCounts" @change="change" />
    <p v-if="filtered && tagIndex.waiting > 0 && !onDevice" class="notice index-notice" role="status">
      <Loader v-if="tagIndex.running" />
      {{ tagIndex.running
        ? `Tanaka is still reading the tags of ${tagIndex.waiting} ${tagIndex.waiting === 1 ? 'favorite' : 'favorites'}. They join the search as she goes.`
        : `Tanaka couldn’t read the tags of ${tagIndex.waiting} ${tagIndex.waiting === 1 ? 'favorite' : 'favorites'}, so the search may miss ${tagIndex.waiting === 1 ? 'it' : 'them'}.` }}
      <button v-if="!tagIndex.running" type="button" class="button button-m" @click="indexFavorites">Try again</button>
    </p>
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
      :items="items"
      :empty="filtered ? 'Tanaka couldn’t find anything.' : 'Tanaka is still waiting for your first favorite!'"
    >
      <template v-if="filtered && search.tags.length > 1" #empty><p>Maybe one fewer tag?</p></template>
    </AlbumItems>
    <p v-else class="loading-state loading-state-initial" role="status"><Loader /> Loading favorites…</p>
  </section>
</template>

<style scoped>
.index-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  margin-block-end: var(--space-4);
}

.index-notice .button { margin: 0; }
</style>
