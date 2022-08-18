<route>
name: posts
alias: /posts
meta:
  title: Posts
  nav:
    icon: page-posts
    order: 1
    authOnly: false
  requiresAuth: false
</route>

<script setup lang="ts">
import { ref } from 'vue'
import ZenBridge, { Danbooru2, Moebooru } from 'zen-bridge'

const testbooru = new Danbooru2('https://safebooru.donmai.us')
const danbooru = new Danbooru2('https://danbooru.donmai.us')

const bridge = new ZenBridge([testbooru, danbooru])

const results = ref()
bridge
  .aggregate('posts', {
    tags: ['fukumaaya', 'rating:s']
  })
  .then((result) => {
    results.value = result.flatMap((r) => r.data)
  })
</script>

<template>
  <div>
    <img
      v-for="post in results"
      :key="post.id"
      :src="post.files.preview"
    >
  </div>
</template>
