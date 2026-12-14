<route>
name: account/revert
meta:
  title: Put your email back
  requiresAuth: false
</route>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { checkEmailRevert, revertEmail } from '@/modules/accountMail'
import { settingsLink } from '@/modules/settingsNavigation'

// Opened from "This was not me" in the mail about a changed email. Opening
// it changes nothing; the button does.
const route = useRoute()
const router = useRouter()
const token = route.hash.slice(1)
const account = ref<{ name: string; email: string }>()
const pending = ref(false)
const error = ref('')

onMounted(async () => {
  try {
    account.value = await checkEmailRevert(token)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not check the link.'
  }
})

async function submit() {
  pending.value = true
  error.value = ''
  try {
    await revertEmail(token)
    await router.replace(settingsLink('account', 'security', 'passkeys'))
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not put the address back.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <AccountCard title="Put your email back">
    <p v-if="!account && !error" role="status">One moment…</p>
    <form v-else-if="account" class="stack" @submit.prevent="submit">
      <p>
        <strong>{{ account.email }}</strong> becomes the email of <strong>{{ account.name }}</strong> again,
        and you are signed in here. Every other device is signed out.
      </p>
      <!-- Whoever changed it could sign in, so they may have left a passkey behind -->
      <p>Then check your passkeys and remove any you do not know.</p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
      <button class="button button-primary button-block" type="submit" :disabled="pending">
        {{ pending ? 'One moment…' : 'Put it back' }}
      </button>
    </form>
    <template v-else>
      <p class="notice notice-error" role="alert">{{ error }}</p>
      <RouterLink class="button button-block" :to="{ name: 'signin' }">Sign in</RouterLink>
    </template>
  </AccountCard>
</template>
