<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { ref } from 'vue'

const authStore = useAuthStore()

function handleLogin(credentials: { email: string; password: string }) {
  authStore.login(credentials)
}

const drawn = ref(false)
setTimeout(() => {
  drawn.value = true
}, 100)
</script>

<template>
  <div>
    <TCheckbox
      v-model="drawn"
      :binary="true"
    />
    <ka
      :drawn="drawn"
      height="150"
    />
    <h1>Tanaka</h1>
    <Auth @login="handleLogin" />
  </div>
</template>
