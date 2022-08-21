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
import { PreviewSize } from '@/types/common'
import ZenBridge, { Danbooru2, Moebooru } from 'zen-bridge'
// @TODO: export properly from the zen-bridge package
import { type Post } from 'zen-bridge/build/module/lib/types/interfaces/data'

const testbooru = new Danbooru2('https://safebooru.donmai.us')
const danbooru = new Danbooru2('https://danbooru.donmai.us')

const bridge = new ZenBridge([testbooru])

const results = ref<Post[]>([])
bridge
  .aggregate<Post>('posts', {
    tags: [],
    limit: 30
  })
  .then(ZenBridge.merge)
  .then((result) => {
    results.value = result
  })

const cropped = ref(false)
const psizes = Object.keys(PreviewSize).filter((key) => !isNaN(Number(key)))
const psize = ref<number>(PreviewSize.Medium)
</script>

<template>
  <input
    v-model="cropped"
    type="checkbox"
    style="margin: 1em;"
  >
  <input
    v-for="s in psizes"
    :key="s"
    v-model="psize"
    type="radio"
    :value="s"
    style="margin: 1em;"
  >
  <div>
    <PostList
      :posts="results"
      :crop="cropped"
      :min-column-width="psize"
    />
  </div>
</template>
