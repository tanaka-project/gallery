<route>
name: help
meta:
  title: Help
  requiresAuth: false
</route>

<script setup lang="ts">
</script>

<template>
  <section class="page">
    <header class="page-header">
      <h1 class="page-title grad-type">Help</h1>
    </header>
    <div class="empty-state card">
      <Icon name="page-posts" thickness="1.5" />
      <h2>Getting around</h2>
      <p>Home holds your pins and pages, Search combines tags with size and sort criteria. On a phone, pinch the gallery to resize previews.</p>
      <RouterLink class="button" :to="{ name: 'posts' }">Browse posts</RouterLink>
    </div>
  </section>
</template>
