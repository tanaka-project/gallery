<route>
name: kitchen
meta:
  title: Kitchen
  requiresAuth: false
</route>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import { devPages, setDevMode } from '@/modules/devMode'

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
    <button type="button" class="button button-quiet" @click="setDevMode(false)">Leave dev mode</button>
    <p class="page-subtitle">Closes the kitchen, returns to the gallery and hides the kitchen's link and commands. The Konami code opens it again.</p>
  </article>
</template>

<style scoped>
.page { display: grid; gap: var(--space-3); justify-items: start; }
.list { justify-self: stretch; }
</style>
