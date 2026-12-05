<route>
name: profile
meta:
  title: Account
  requiresAuth: true
</route>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const pending = ref(false)
const error = ref('')

async function signOut() {
  pending.value = true
  error.value = ''
  try {
    await auth.logout()
    await router.replace({ name: 'posts' })
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not sign out.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section class="account">
    <h1>{{ auth.username }}</h1>
    <p>{{ auth.user?.email }}</p>
    <RouterLink :to="{ name: 'posts', query: { board: 'testbooru' } }">Browse Testbooru</RouterLink>
    <p><RouterLink :to="{ name: 'profile/preference' }">Manage image boards</RouterLink></p>
    <button type="button" :disabled="pending" @click="signOut">Sign out</button>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
.account {
  max-width: 40rem;
  margin-inline: auto;
  padding: 1rem;
}

.account button {
  display: block;
  margin-block-start: 1rem;
}
</style>
