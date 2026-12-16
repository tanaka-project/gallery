<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { changeEmail, removeEmail, sendVerification } from '@/modules/accountMail'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const editingEmail = ref(false)
const emailDraft = ref('')
const emailField = ref<HTMLInputElement>()
const linkSent = ref(false)

const emailHelp = computed(() => {
  const user = auth.user
  if (!user?.email) return 'Add an email so Tanaka can help you sign in if you lose your passkeys.'
  if (user.emailVerified) return `${user.email} · Verified`
  return linkSent.value
    ? `${user.email} · A link to verify it is on its way.`
    : `${user.email} · Verify this email before you can use it for account recovery.`
})

async function editEmail() {
  editingEmail.value = true
  emailDraft.value = auth.user?.email ?? ''
  await nextTick()
  emailField.value?.focus()
}

async function saveEmail() {
  if (await run('email', () => changeEmail(emailDraft.value.trim()))) {
    editingEmail.value = false
    linkSent.value = !auth.user?.emailVerified
  }
}

async function verify() {
  if (await run('verify', sendVerification)) linkSent.value = true
}

async function dropEmail() {
  if (await run('drop-email', removeEmail)) linkSent.value = false
}

const busy = ref('')
const error = ref('')
const confirmingRemoval = ref(false)

async function run(key: string, work: () => Promise<void>) {
  busy.value = key
  error.value = ''
  try {
    await work()
    return true
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not reach the Tanaka server.'
    return false
  } finally {
    busy.value = ''
  }
}

async function remove() {
  if (await run('remove', () => auth.removePassword())) {
    confirmingRemoval.value = false
  }
}
</script>

<template>
  <SettingRow name="email" label="Email" :help="emailHelp">
    <form v-if="editingEmail" class="password-actions vault-password-form" @submit.prevent="saveEmail">
      <input
        ref="emailField"
        v-model="emailDraft"
        type="email"
        aria-label="Email"
        autocomplete="email"
        required
        maxlength="254"
        :disabled="busy !== ''"
        @keydown.esc.prevent="editingEmail = false"
      >
      <button type="button" class="button button-m button-quiet" :disabled="busy !== ''" @click="editingEmail = false">Cancel</button>
      <button type="submit" class="button button-m" :disabled="busy !== ''">{{ busy === 'email' ? 'Saving…' : 'Save' }}</button>
    </form>
    <div v-else class="password-actions">
      <button
        v-if="auth.user?.email && !auth.user.emailVerified"
        type="button"
        class="button button-m"
        :disabled="busy !== ''"
        @click="verify"
      >
        {{ busy === 'verify' ? 'Sending…' : linkSent ? 'Send again' : 'Verify' }}
      </button>
      <button type="button" class="button button-m" :class="{ 'button-quiet': auth.user?.email }" :disabled="busy !== ''" @click="editEmail">
        {{ auth.user?.email ? 'Change' : 'Add' }}
      </button>
      <button
        v-if="auth.user?.email && !auth.user.hasPassword"
        type="button"
        class="button button-m button-quiet button-danger"
        :disabled="busy !== ''"
        @click="dropEmail"
      >
        Remove
      </button>
    </div>
  </SettingRow>

  <SettingRow
    v-if="auth.user?.hasPassword"
    name="password"
    label="Password"
    :help="confirmingRemoval ? 'Removing your password also removes your vault password. You’ll need a passkey to sign in.' : undefined"
  >
    <div v-if="confirmingRemoval" class="password-actions">
      <button type="button" class="button button-m button-quiet" :disabled="busy !== ''" @click="confirmingRemoval = false">Cancel</button>
      <button type="button" class="button button-m button-quiet button-danger" :disabled="busy !== ''" @click="remove">
        {{ busy === 'remove' ? 'Removing…' : 'Remove password' }}
      </button>
    </div>
    <button v-else type="button" class="button button-m button-quiet button-danger" :disabled="busy !== ''" @click="confirmingRemoval = true">
      Remove
    </button>
  </SettingRow>
  <SettingRow v-else name="password" label="Password" help="None. This account signs in with passkeys." />

  <p v-if="error" class="notice notice-error inset" role="alert">{{ error }}</p>
</template>

<style scoped>
.password-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.vault-password-form {
  flex: 1 1 18rem;
}

.vault-password-form input {
  flex: 1 1 10rem;
  min-width: 0;
}
</style>
