<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { readyToWrap, setVaultPassword, vaultHasPassword } from '@/modules/vault'
import { useAuthStore } from '@/stores/auth'

// The login password, which can be removed once passkeys sign in and open
// the vault, and the vault password, which only opens board accounts.
const auth = useAuthStore()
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
