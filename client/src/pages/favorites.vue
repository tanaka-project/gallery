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
import { isNetworkFailure, tanakaRequest } from '@/modules/tanakaApi'
import { offlineStatus } from '@/modules/offlineStatus'
import { favoritesList, mirror } from '@/modules/accountMirror'
import { vaultState } from '@/modules/vault'

defineOptions({ name: 'FavoritesGallery' })

const items = ref<AlbumItem[]>()
const error = ref('')
// Nothing saved on this device yet, and the server is out of reach.
const waiting = ref(false)

// Offline, or while writes wait to be sent, the list comes from this device's
// copy, which already holds those writes.
async function load() {
  error.value = ''
  waiting.value = false
  if (!offlineStatus.online || offlineStatus.pending > 0) {
    fromDevice()
    return
  }
  try {
    items.value = await tanakaRequest<AlbumItem[]>('/profile/favorites')
  } catch (reason) {
    if (!isNetworkFailure(reason)) error.value = reason instanceof Error ? reason.message : 'Could not load your favorites.'
    else fromDevice()
  }
}

function fromDevice() {
  items.value = favoritesList()
  waiting.value = !mirror.favoritesComplete && !items.value.length
}

// Loads on the first visit and again on every return, as a favorite may
// have changed on the post. The grid keeps its tiles until the list arrives.
onActivated(load)

// Back online, a list that could not load tries again on its own.
watch(() => offlineStatus.online, (online) => { if (online && waiting.value) void load() })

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
    <AlbumItems v-else-if="items" :items="items" empty="Tanaka is still waiting for your first favorite!" />
    <p v-else class="loading-state loading-state-initial" role="status"><Loader /> Loading favorites…</p>
  </section>
</template>
