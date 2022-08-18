<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
const authStore = useAuthStore()
</script>

<template>
  <div class="avatar-frame">
    <img
      v-if="authStore.isLoggedIn"
      class="avatar"
      src="@/assets/tanaka.webp"
      alt="NAKATA"
    >
    <img
      v-else
      class="avatar anon"
      src="@/assets/logo_mono.svg"
      alt="Generic Avatar"
    >
  </div>
</template>

<style scoped>
.avatar-frame {
  display: inline-flex;
  height: 100%;
  aspect-ratio: 1;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  object-fit: cover;
  overflow: hidden;
  background-color: hsl(var(--primary-dark));
}

.avatar {
  width: 100%;
  height: 100%;
}

.avatar.anon {
  width: 50%;
  height: 50%;
}
</style>