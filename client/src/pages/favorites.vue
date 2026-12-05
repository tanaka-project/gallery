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
  <section class="profile-favorites">
    <h1>Tanaka favorites</h1>
    <p v-if="error" role="alert">{{ error }} <button type="button" @click="load">Try again</button></p>
    <AlbumItems v-else-if="items" :items="items" empty="You have no Tanaka favorites yet." />
    <p v-else role="status">Loading favorites…</p>
  </section>
</template>

<style scoped>
.profile-favorites {
  padding: 1rem 1rem 7rem;
}
</style>
