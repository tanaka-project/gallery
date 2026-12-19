<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { springEnter } from '@/modules/motion'
import { unlockRequest, vaultHasPassword } from '@/modules/vault'
import { confirmRequest } from '@/modules/confirmIdentity'
import { canUsePasskeys, confirmWithPasskey, deletionCredential, listPasskeys, unlockWithPasskey } from '@/modules/passkeys'
import { useAuthStore } from '@/stores/auth'

// One dialog asks for the Tanaka password for both reasons: to unlock board
// accounts, and to confirm it's the owner before a sensitive change. A
// confirmation unlocks board accounts too when the password opens them.
const auth = useAuthStore()
const dialog = ref<HTMLDialogElement>()
const field = ref<HTMLInputElement>()
const password = ref('')
const pending = ref(false)
const error = ref('')
const mode = ref<'unlock' | 'confirm'>('unlock')
// Confirming takes the login password; unlocking, the vault password, which
// an account without a login password may still have.
const vaultPassword = ref(false)
const withPassword = computed(() => mode.value === 'confirm' ? auth.user?.hasPassword !== false : auth.user?.hasPassword !== false || vaultPassword.value)
// A confirmation accepts any of the account's passkeys; unlocking, one that
// has a vault wrap.
const passkey = ref(false)
const deleteUser = computed(() => mode.value === 'confirm' ? confirmRequest.value?.deleteUser : undefined)

async function offerPasskey(next: 'unlock' | 'confirm') {
  passkey.value = false
  if (next === 'unlock') vaultPassword.value = await vaultHasPassword().catch(() => false)
  if (!await canUsePasskeys()) {
    if (deleteUser.value && !withPassword.value) error.value = 'Open Tanaka in a browser that supports passkeys to delete this account.'
    return
  }
  if (deleteUser.value && !withPassword.value) {
    passkey.value = true
    return
  }
  const passkeys = await listPasskeys().catch(() => [])
  passkey.value = next === 'confirm' ? passkeys.length > 0 : passkeys.some((passkey) => passkey.unlocks)
}

async function open(next: 'unlock' | 'confirm') {
  if (!dialog.value) return
  mode.value = next
  password.value = ''
  error.value = ''
  passkey.value = false
  if (auth.user) void offerPasskey(next)
  if (!dialog.value.open) {
    dialog.value.showModal()
    springEnter(dialog.value, () => {})
  }
  await nextTick()
  field.value?.focus()
}

watch(unlockRequest, (request) => { if (request) void open('unlock') })
watch(confirmRequest, (request) => { if (request) void open('confirm') })

function finish(done: boolean) {
  password.value = ''
  dialog.value?.close()
  const request = mode.value === 'confirm' ? confirmRequest.value : unlockRequest.value
  request?.resolve(done)
}

async function usePasskey() {
  pending.value = true
  error.value = ''
  try {
    if (mode.value === 'confirm') {
      const id = deleteUser.value
      if (id !== undefined) {
        const credential = await deletionCredential()
        if (!credential || deleteUser.value !== id) return
        await auth.deleteAccount(id, { credential })
        finish(true)
      } else if (await confirmWithPasskey()) finish(true)
      return
    }
    const opened = await unlockWithPasskey()
    if (opened) finish(true)
    else if (opened === false) error.value = 'This passkey does not open your board accounts. Use the password.'
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not confirm with the passkey.'
  } finally {
    pending.value = false
  }
}

async function submit() {
  pending.value = true
  error.value = ''
  try {
    if (deleteUser.value !== undefined) await auth.deleteAccount(deleteUser.value, { password: password.value })
    else if (mode.value === 'confirm') await auth.confirmIdentity(password.value)
    else await auth.unlockBoardAccounts(password.value)
    password.value = ''
    finish(true)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message
      : mode.value === 'confirm' ? 'Could not confirm your password.' : 'Could not unlock board accounts.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <dialog ref="dialog" class="vault-unlock glass-rim" aria-labelledby="vault-unlock-title" @cancel.prevent="!pending && finish(false)">
    <form class="stack" @submit.prevent="submit">
      <svg class="vault-lock" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="5" y="11" width="14" height="10" rx="2.5" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      <template v-if="mode === 'confirm'">
        <h2 id="vault-unlock-title">{{ deleteUser ? 'Delete account permanently?' : 'Confirm it’s you' }}</h2>
        <p v-if="deleteUser">Verifying now permanently deletes <strong>{{ auth.user?.email || auth.user?.name }}</strong> and your Tanaka data. This can’t be undone.</p>
        <p v-else-if="withPassword">Enter your <strong>Tanaka</strong> password{{ passkey ? ' or use a passkey' : '' }} to continue.</p>
        <p v-else>Use one of your passkeys to continue.</p>
      </template>
      <template v-else>
        <h2 id="vault-unlock-title">Unlock board accounts</h2>
        <p>
          Your board API keys and passwords are encrypted in your browser,
          so not even the Tanaka server can read them.
          <template v-if="withPassword">Enter your vault password{{ passkey ? ' or use a passkey' : '' }} to use them here. Unless you set another, it is your <strong>Tanaka</strong> password.</template>
          <template v-else-if="passkey">Use a passkey to open them here.</template>
          <template v-else>No passkey on this account opens them yet. Sign out and use a recovery code, or reset board accounts in Preferences › Board connections.</template>
        </p>
      </template>
      <input v-if="auth.user?.email" class="visually-hidden" type="email" autocomplete="username" :value="auth.user?.email" tabindex="-1" aria-hidden="true" readonly>
      <label v-if="withPassword" class="field">
        {{ mode === 'confirm' ? 'Tanaka password' : 'Vault password' }}
        <input ref="field" v-model="password" type="password" autocomplete="current-password" required :disabled="pending">
      </label>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
      <div class="vault-actions">
        <button v-if="passkey && withPassword" type="button" class="button button-quiet vault-passkey" :class="{ 'button-danger': deleteUser }" :disabled="pending" @click="usePasskey">
          {{ deleteUser ? 'Delete with passkey' : 'Use a passkey' }}
        </button>
        <button type="button" class="button button-quiet" :disabled="pending" @click="finish(false)">Cancel</button>
        <button v-if="!withPassword && passkey" type="button" class="button" :class="deleteUser ? 'button-danger' : 'button-primary'" :disabled="pending" @click="usePasskey">
          {{ pending ? 'One moment…' : deleteUser ? 'Delete with passkey' : 'Use a passkey' }}
        </button>
        <button v-if="withPassword" type="submit" class="button" :class="deleteUser ? 'button-danger' : 'button-primary'" :disabled="pending">
          {{ mode === 'confirm' ? (pending ? 'Confirming…' : deleteUser ? 'Delete permanently' : 'Confirm') : (pending ? 'Unlocking…' : 'Unlock') }}
        </button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.vault-unlock {
  box-sizing: border-box;
  width: min(24rem, calc(100vw - 2rem));
  padding: 1.6rem;
  border: 0;
  border-radius: var(--radius-m);
  /* A dialog floats: glass like the other popouts */
  background: var(--fill-glass);
  -webkit-backdrop-filter: var(--popout-filter);
  backdrop-filter: var(--popout-filter);
  color: hsl(var(--neutral-light));
  box-shadow: var(--popout-shadow);
  text-align: center;
}

.vault-unlock::backdrop {
  background: hsl(var(--compl-background) / 55%);
}

.vault-unlock h2 {
  margin: 0;
  font-size: var(--type-title);
  font-weight: 800;
}

.vault-unlock p {
  margin: 0;
  color: hsl(var(--text-muted));
  font-size: var(--type-body);
  line-height: 1.45;
}

.vault-unlock p strong {
  color: hsl(var(--neutral-light));
}

.vault-unlock .field {
  text-align: start;
}

.vault-lock {
  justify-self: center;
  width: 2.25rem;
  height: 2.25rem;
  fill: none;
  stroke: hsl(var(--primary-light));
  stroke-width: 1.6;
  stroke-linecap: round;
}

.vault-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2);
}

.vault-passkey {
  margin-inline-end: auto;
}
</style>
