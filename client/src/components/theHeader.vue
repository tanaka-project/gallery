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
    <router-link :to="{ name: 'kksink' }">
      <TButton label="Sink" />
    </router-link>
    <router-link :to="{ name: 'authsink' }">
      <TButton label="Fridge" />
    </router-link>
    <router-link :to="{ name: 'realtrash' }">
      <TButton label="Trash Can" />
    </router-link>
    <router-link
      v-if="authStore.isLoggedIn"
      :to="{ name: 'profile/preference' }"
      class="ml-2"
    >
      {{ authStore.username }}
    </router-link>

    <TButton
      v-if="authStore.isLoggedIn"
      label="Sign Out"
      class="p-button-danger"
      @click="authStore.logout"
    />
    <router-link
      v-else
      :to="{ name: 'signin' }"
    >
      <TButton label="Sign In" />
    </router-link>
  </header>
</template>