<route>
name: account/recover
meta:
  title: Get back in
  requiresAuth: false
</route>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { checkRecoveryLink, completeRecovery } from '@/modules/accountMail'
import { settingsLink } from '@/modules/settingsNavigation'

// Opened from the link in a recovery mail. Opening it changes nothing: the
// link is spent only when this form is sent, so a mail scanner that follows
// it does no harm.
const route = useRoute()
const router = useRouter()
const token = route.hash.slice(1)
const account = ref<{ name: string; hasPassword: boolean }>()
const password = ref('')
const pending = ref(false)
const error = ref('')

onMounted(async () => {
  try {
    account.value = await checkRecoveryLink(token)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not check the link.'
  }
})

async function submit() {
  pending.value = true
  error.value = ''
  try {
    await completeRecovery(token, account.value?.hasPassword ? password.value : undefined)
    await router.replace(settingsLink('account', 'security', 'passkeys'))
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not finish.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <AccountCard title="Get back in">
    <p v-if="!account && !error" role="status">One moment…</p>
    <form v-else-if="account" class="stack" @submit.prevent="submit">
      <p v-if="account.hasPassword">Choose a new password for <strong>{{ account.name }}</strong>.</p>
      <p v-else>Sign in as <strong>{{ account.name }}</strong>, then add a passkey on this device.</p>
      <label v-if="account.hasPassword" class="field">
        New password
        <input v-model="password" type="password" required minlength="12" maxlength="72" autocomplete="new-password" :disabled="pending">
      </label>
      <!-- The server never has the vault's key, so the email cannot open it -->
      <p>
        Every other device will be signed out. Board accounts stay locked until a passkey, your vault password or a recovery code opens them.
      </p>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
      <button class="button button-primary button-block" type="submit" :disabled="pending">
        {{ pending ? 'One moment…' : account.hasPassword ? 'Save and sign in' : 'Sign in' }}
      </button>
    </form>
    <template v-else>
      <p class="notice notice-error" role="alert">{{ error }}</p>
      <RouterLink class="button button-block" :to="{ name: 'signin' }">Sign in</RouterLink>
    </template>
  </AccountCard>
</template>
