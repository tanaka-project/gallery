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
import { onMounted, ref } from 'vue'
import type { AlbumItem } from '@/modules/albums'
import { tanakaRequest } from '@/modules/tanakaApi'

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

onMounted(load)
</script>

<template>
  <section class="page page-wide">
    <header class="page-header">
      <h1 class="page-title grad-type">Favorites</h1>
      <p class="page-subtitle">Posts you favorited in Tanaka, from any board.</p>
    </header>
    <p v-if="error" class="notice notice-error" role="alert">
      {{ error }}
      <button type="button" class="button button-small" @click="load">Try again</button>
    </p>
    <AlbumItems v-else-if="items" :items="items" empty="No favorites yet" />
    <p v-else class="notice" role="status">Loading favorites…</p>
  </section>
</template>
