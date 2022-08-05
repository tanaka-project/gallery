<route>
name: signin
meta:
  title: ...
  requiresAuth: false
</route>

<script setup lang="ts">
import { onBeforeMount } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { router } from '@/router'

const authStore = useAuthStore()
onBeforeMount(() => {
  if (authStore.isLoggedIn) {
    router.replace({ name: 'profile' })
  }
})
</script>

<template>
  <div>
    <!-- @TODO handle errors -->
    <Auth @login="authStore.login" />
  </div>
</template>