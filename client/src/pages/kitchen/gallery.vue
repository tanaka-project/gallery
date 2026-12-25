<route>
name: kitchengallery
meta:
  title: Gallery chapters
  requiresAuth: false
</route>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { galleryChapters } from '@/modules/devMode'

// Use Posts itself so the search panel, mobile pill and viewer keep their routes.
const router = useRouter()
const route = useRoute()
onMounted(() => {
  galleryChapters.value = true
  void router.replace({ name: 'posts', query: route.query })
})
</script>

<template><Loader /></template>
