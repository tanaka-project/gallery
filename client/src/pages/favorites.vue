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
import { onActivated, ref, watch } from 'vue'
import type { AlbumItem } from '@/modules/albums'
import { syncRecentFavorites } from '@/modules/boardAccounts'
import { boards } from '@/modules/boards'
import { tanakaRequest } from '@/modules/tanakaApi'
import { vaultState } from '@/modules/vault'

defineOptions({ name: 'FavoritesGallery' })

const items = ref<AlbumItem[]>()
const error = ref('')

async function load() {
  error.value = ''
  try {
    items.value = await tanakaRequest<AlbumItem[]>('/profile/favorites')
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not load your favorites.'
  }
}

// Loads on the first visit and again on every return, as a favorite may
// have changed on the post. The grid keeps its tiles until the list arrives.
onActivated(load)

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
    <p v-if="error" class="notice notice-error" role="alert">
      {{ error }}
      <button type="button" class="button button-small" @click="load">Try again</button>
    </p>
    <AlbumItems v-else-if="items" :items="items" empty="No favorites yet" />
    <p v-else class="loading-state loading-state-initial" role="status"><Loader /> Loading favorites…</p>
  </section>
</template>
