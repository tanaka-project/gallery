<route>
name: kitchen
meta:
  title: Kitchen
  requiresAuth: false
</route>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import { devMode, devPages, setDevMode } from '@/modules/devMode'

// The way into every developer page. It reads the router, so a page added
// under pages/kitchen/ (or a /dev/ route in router.ts) lists itself here.
const pages = devPages(useRouter())
</script>

<template>
  <article class="page">
    <header class="page-header">
      <h1 class="page-title grad-type">Kitchen</h1>
    </header>
    <ul class="list" data-spotlight>
      <li v-for="page in pages" :key="page.path" class="list-row">
        <RouterLink class="list-main" :to="page.path">
          <span class="list-title">{{ page.title }}</span>
          <span class="list-meta">{{ page.path }}</span>
        </RouterLink>
      </li>
    </ul>
    <button v-if="devMode" type="button" class="button button-quiet" @click="setDevMode(false)">Leave dev mode</button>
    <button v-else type="button" class="button button-quiet" @click="setDevMode(true)">Turn on dev mode</button>
    <p v-if="devMode" class="page-subtitle">Hides the Kitchen link and the developer commands again. The Konami code brings them back.</p>
  </article>
</template>

<style scoped>
.page { display: grid; gap: var(--space-3); justify-items: start; }
.list { justify-self: stretch; }
</style>
