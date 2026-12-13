<route>
name: account/register
meta:
  title: Create account
  requiresAuth: false
</route>

<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { completeRegistration } from '@/modules/accountMail'

// Opened from the link in a registration mail. Only the button spends the
// link, so a mail scanner that opens the page, scripts and all, makes no
// account. The token is in the fragment and reaches the server in the post.
const route = useRoute()
const router = useRouter()
const pending = ref(false)
const error = ref('')

async function submit() {
  pending.value = true
  error.value = ''
  try {
    await completeRegistration(route.hash.slice(1))
    await router.replace({ name: 'posts' })
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not create the account.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <AccountCard title="Create account">
    <form class="stack" @submit.prevent="submit">
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
      <button class="button button-primary button-block" type="submit" :disabled="pending">
        {{ pending ? 'One moment…' : 'Create my account' }}
      </button>
      <RouterLink v-if="error" class="button button-quiet button-block" :to="{ name: 'signup' }">Register again</RouterLink>
    </form>
  </AccountCard>
</template>
