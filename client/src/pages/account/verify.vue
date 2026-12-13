<route>
name: account/verify
meta:
  title: Verify email
  requiresAuth: false
</route>

<script setup lang="ts">
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { verifyEmail } from '@/modules/accountMail'
import { settingsLink } from '@/modules/settingsNavigation'
import { useAuthStore } from '@/stores/auth'

// Opened from the link in a verification mail. Only the button spends the
// link, so a mail scanner that opens the page does not use it up.
const route = useRoute()
const auth = useAuthStore()
const state = ref<'ready' | 'working' | 'done'>('ready')
const error = ref('')

async function submit() {
  state.value = 'working'
  error.value = ''
  try {
    await verifyEmail(route.hash.slice(1))
    state.value = 'done'
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not verify the email.'
    state.value = 'ready'
  }
}
</script>

<template>
  <AccountCard title="Verify email">
    <template v-if="state === 'done'">
      <p role="status">Your email is verified. If you lose your passkeys or password, a link sent there gets you back in.</p>
      <RouterLink class="button button-primary button-block" :to="auth.isLoggedIn ? settingsLink('privacy') : { name: 'posts' }">
        {{ auth.isLoggedIn ? 'Open Privacy & security' : 'Continue' }}
      </RouterLink>
    </template>
    <form v-else class="stack" @submit.prevent="submit">
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
      <button class="button button-primary button-block" type="submit" :disabled="state === 'working'">
        {{ state === 'working' ? 'One moment…' : 'Verify my email' }}
      </button>
    </form>
  </AccountCard>
</template>
