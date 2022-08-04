<route>
name: signin
meta:
  title: ...
  requiresAuth: false
</route>

<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
</script>

<template>
  <div>
    <!-- @TODO handle errors -->
    <Auth @login="authStore.login" />
  </div>
</template>