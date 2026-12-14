<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { readyToWrap, setVaultPassword, vaultHasPassword } from '@/modules/vault'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const vaultPassword = ref<boolean>()
const busy = ref(false)
const error = ref('')
const editing = ref(false)
const draft = ref('')
const field = ref<HTMLInputElement>()

const vaultHelp = computed(() => {
  if (vaultPassword.value === undefined) return undefined
  return vaultPassword.value
    ? 'Opens board accounts where no passkey can. It never signs in.'
    : 'Not set. Board accounts open with a passkey or a recovery code.'
})

async function edit() {
  editing.value = true
  draft.value = ''
  await nextTick()
  field.value?.focus()
}

async function save() {
  const user = auth.user
  if (!user) return
  busy.value = true
  error.value = ''
  try {
    if (!await readyToWrap(user.id, user.hasPassword)) throw new Error('Unlock board accounts to set their password.')
    await setVaultPassword(user.id, draft.value, auth.csrfToken)
    editing.value = false
    draft.value = ''
    vaultPassword.value = true
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not save the vault password.'
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  vaultPassword.value = await vaultHasPassword().catch(() => undefined)
})
</script>

<template>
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
        :disabled="busy"
        @keydown.esc.prevent="editing = false"
      >
      <button type="button" class="button button-m button-quiet" :disabled="busy" @click="editing = false">Cancel</button>
      <button type="submit" class="button button-m" :disabled="busy">{{ busy ? 'Saving…' : 'Save' }}</button>
    </form>
    <button v-else type="button" class="button button-m" :disabled="busy || vaultPassword === undefined" @click="edit">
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
