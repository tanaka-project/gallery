<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'

const authStore = useAuthStore()
</script>

<template>
  <header style="height: 60px;">
    <router-link to="/">
      <Ka height="100%" />
    </router-link>
    Tanaka Gallery
    <router-link to="/kksink">
      <TButton label="Sink" />
    </router-link>
    <router-link :to="{ name: 'authsink' }">
      <TButton label="AUTHSINK" />
    </router-link>
    <TButton
      label="Logout"
      @click="authStore.logout"
    />
  </header>
</template>