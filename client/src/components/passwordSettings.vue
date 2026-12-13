<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { readyToWrap, setVaultPassword, vaultHasPassword } from '@/modules/vault'
import { changeEmail, removeEmail, sendVerification } from '@/modules/accountMail'
import { useAuthStore } from '@/stores/auth'

// The email, which once verified gets the account back with a link; the
// login password, which can be removed once passkeys sign in and open the
// vault; and the vault password, which only opens board accounts.
const auth = useAuthStore()
const editingEmail = ref(false)
const emailDraft = ref('')
const emailField = ref<HTMLInputElement>()
const linkSent = ref(false)

const emailHelp = computed(() => {
  const user = auth.user
  if (!user?.email) return 'None. Add one to get back in with a link if you lose your passkeys.'
  if (user.emailVerified) return `${user.email} · Verified`
  return linkSent.value
    ? `${user.email} · A link to verify it is on its way.`
    : `${user.email} · Not verified, so it cannot get the account back yet.`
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
const vaultPassword = ref<boolean>()
const busy = ref('')
const error = ref('')
const confirmingRemoval = ref(false)
const editing = ref(false)
const draft = ref('')
const field = ref<HTMLInputElement>()

const vaultHelp = computed(() => {
  if (vaultPassword.value === undefined) return undefined
  return vaultPassword.value
    ? 'Opens board accounts where no passkey can. It never signs in.'
    : 'Not set. Board accounts open with a passkey or a recovery code.'
})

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

async function edit() {
  editing.value = true
  draft.value = ''
  await nextTick()
  field.value?.focus()
}

async function save() {
  const user = auth.user
  if (!user) return
  const done = await run('vault', async () => {
    if (!await readyToWrap(user.id, user.hasPassword)) throw new Error('Unlock board accounts to set their password.')
    await setVaultPassword(user.id, draft.value, auth.csrfToken)
  })
  if (!done) return
  editing.value = false
  draft.value = ''
  vaultPassword.value = true
}

async function remove() {
  if (await run('remove', () => auth.removePassword())) {
    confirmingRemoval.value = false
    vaultPassword.value = false
  }
}

onMounted(async () => {
  vaultPassword.value = await vaultHasPassword().catch(() => undefined)
})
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
    :help="confirmingRemoval ? 'Remove it? You will sign in with passkeys only, and the vault password goes with it.' : 'Signs in with your email.'"
  >
    <div v-if="confirmingRemoval" class="password-actions">
      <button type="button" class="button button-m button-quiet" :disabled="busy !== ''" @click="confirmingRemoval = false">Keep</button>
      <button type="button" class="button button-m button-quiet button-danger" :disabled="busy !== ''" @click="remove">
        {{ busy === 'remove' ? 'Removing…' : 'Remove password' }}
      </button>
    </div>
    <button v-else type="button" class="button button-m button-quiet button-danger" :disabled="busy !== ''" @click="confirmingRemoval = true">
      Remove
    </button>
  </SettingRow>
  <SettingRow v-else name="password" label="Password" help="None. This account signs in with passkeys." />

  <SettingRow name="vault-password" label="Vault password" :help="vaultHelp">
    <form v-if="editing" class="password-actions vault-password-form" @submit.prevent="save">
      <input
        ref="field"
        v-model="draft"
        type="password"
        aria-label="New vault password"
        autocomplete="off"
        required
        minlength="12"
        maxlength="200"
        :disabled="busy !== ''"
        @keydown.esc.prevent="editing = false"
      >
      <button type="button" class="button button-m button-quiet" :disabled="busy !== ''" @click="editing = false">Cancel</button>
      <button type="submit" class="button button-m" :disabled="busy !== ''">{{ busy === 'vault' ? 'Saving…' : 'Save' }}</button>
    </form>
    <button v-else type="button" class="button button-m" :disabled="busy !== '' || vaultPassword === undefined" @click="edit">
      {{ vaultPassword ? 'Change' : 'Set' }}
    </button>
  </SettingRow>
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
