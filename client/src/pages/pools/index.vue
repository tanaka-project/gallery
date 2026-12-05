<route>
name:
meta:
  title: Pools
  nav:
    icon: page-pools
    order: 3
    authOnly: false
  requiresAuth: false
</route>

<script setup lang="ts">
</script>

<template>
  <section class="page">
    <header class="page-header">
      <h1 class="page-title grad-type">Pools</h1>
    </header>
    <div class="empty-state card">
      <Icon name="page-pools" thickness="1.5" />
      <h2>Pools are on the way</h2>
      <p>Browsing curated post series from each board is coming soon.</p>
      <RouterLink class="button" :to="{ name: 'posts' }">Browse posts</RouterLink>
    </div>
  </section>
</template>
