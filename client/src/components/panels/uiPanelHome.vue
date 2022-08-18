<script setup lang="ts">
import { inject } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { isMobileKey } from '@/types/symbols'
const isMobile = inject(isMobileKey)
const authStore = useAuthStore()
</script>

<template>
  <div>
    <router-link
      v-if="authStore.isLoggedIn"
      :to="{ name: 'profile/preference' }"
      class="username-display grad-type"
    >
      {{ authStore.username }}
    </router-link>
    <Navigation v-if="isMobile" />

    <section
      v-if="authStore.isLoggedIn"
      class="pins"
    >
      <h1>Pins</h1>
      <Pins />
    </section>
    <section
      v-else
      class="signin"
    >
      <h1>Sign In</h1>
      <h2>Access albums, favorites, and more.</h2>
      <Auth />
    </section>
  </div>
</template>

<style>
.username-display {
  display: block;
  font-size: 2em;
  margin-block: 1rem 0.5rem;
  font-weight: bold;
  color: #fff;
  text-decoration: none;
  text-align: center;
}
</style>