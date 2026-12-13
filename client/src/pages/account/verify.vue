<route>
name: account/verify
meta:
  title: Verify email
  requiresAuth: false
</route>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { verifyEmail } from '@/modules/accountMail'
import { settingsLink } from '@/modules/settingsNavigation'
import { useAuthStore } from '@/stores/auth'

// Opened from the link in a verification mail. The token is in the
// fragment, so it reaches the server only in this post.
const route = useRoute()
const auth = useAuthStore()
const state = ref<'working' | 'done' | 'failed'>('working')
const error = ref('')

onMounted(async () => {
  try {
    await verifyEmail(route.hash.slice(1))
    state.value = 'done'
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not verify the email.'
    state.value = 'failed'
  }
})
</script>

<template>
  <AccountCard title="Verify email">
    <p v-if="state === 'working'" role="status">One moment…</p>
    <template v-else-if="state === 'done'">
      <p role="status">Your email is verified. If you lose your passkeys or password, a link sent there gets you back in.</p>
      <RouterLink class="button button-primary button-block" :to="auth.isLoggedIn ? settingsLink('privacy') : { name: 'posts' }">
        {{ auth.isLoggedIn ? 'Open Privacy & security' : 'Continue' }}
      </RouterLink>
    </template>
    <template v-else>
      <p class="notice notice-error" role="alert">{{ error }}</p>
      <RouterLink class="button button-block" :to="{ name: 'posts' }">Continue</RouterLink>
    </template>
  </AccountCard>
</template>
