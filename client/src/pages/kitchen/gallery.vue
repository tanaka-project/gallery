<route>
name: kitchengallery
meta:
  title: Gallery chapters
  requiresAuth: false
</route>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { chapterColumns, galleryChapters } from '@/modules/devMode'

// Use Posts itself so the search panel, mobile pill and viewer keep their routes.
const router = useRouter()
const route = useRoute()
onMounted(() => {
  const { columns, ...query } = route.query
  chapterColumns.value = columns === '1'
  galleryChapters.value = true
  void router.replace({ name: 'posts', query })
})
</script>

<template><Loader /></template>
