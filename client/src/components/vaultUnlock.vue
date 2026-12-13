<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { springEnter } from '@/modules/motion'
import { unlockRequest } from '@/modules/vault'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const dialog = ref<HTMLDialogElement>()
const field = ref<HTMLInputElement>()
const password = ref('')
const pending = ref(false)
const error = ref('')

watch(unlockRequest, async (request) => {
  if (!request || !dialog.value) return
  password.value = ''
  error.value = ''
  dialog.value.showModal()
  springEnter(dialog.value, () => {})
  await nextTick()
  field.value?.focus()
})

function finish(unlocked: boolean) {
  dialog.value?.close()
  unlockRequest.value?.resolve(unlocked)
}

async function unlock() {
  pending.value = true
  error.value = ''
  try {
    await auth.unlockBoardAccounts(password.value)
    password.value = ''
    finish(true)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not unlock board accounts.'
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <dialog ref="dialog" class="vault-unlock glass-rim" aria-labelledby="vault-unlock-title" @cancel.prevent="finish(false)">
    <form class="stack" @submit.prevent="unlock">
      <svg class="vault-lock" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="5" y="11" width="14" height="10" rx="2.5" />
        <path d="M8 11V8a4 4 0 0 1 8 0v3" />
      </svg>
      <h2 id="vault-unlock-title">Unlock board accounts</h2>
      <p>
        Your board API keys and passwords are encrypted with your <strong>Tanaka</strong> password,
        so not even the Tanaka server can read them. Enter it to use them in this browser.
      </p>
      <input class="visually-hidden" type="email" autocomplete="username" :value="auth.user?.email" tabindex="-1" aria-hidden="true" readonly>
      <label class="field">
        Tanaka password
        <input ref="field" v-model="password" type="password" autocomplete="current-password" required :disabled="pending">
      </label>
      <p v-if="error" class="notice notice-error" role="alert">{{ error }}</p>
      <div class="vault-actions">
        <button type="button" class="button button-quiet" :disabled="pending" @click="finish(false)">Cancel</button>
        <button type="submit" class="button button-primary" :disabled="pending">{{ pending ? 'Unlocking…' : 'Unlock' }}</button>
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
  backdrop-filter: blur(6px);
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
  justify-content: flex-end;
  gap: var(--space-2);
}
</style>
