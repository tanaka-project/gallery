<script setup lang="ts">
import { useHead } from '@vueuse/head'
useHead({
  title: 'Tanaka Gallery',
  // meta: [
  //   { name: 'description', content: 'Opinionated Vite Starter Template' },
  //   {
  //     name: 'theme-color',
  //     content: computed(() => isDark.value ? '#00aba9' : '#ffffff'),
  //   },
  // ],
  link: [
    {
      rel: 'icon',
      type: 'image/svg+xml',
      href: '/favicon.svg'
    }
  ]
})
</script>

<template>
  <RouterView />
</template>