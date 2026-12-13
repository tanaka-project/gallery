<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { ageOf } from '@/modules/age'
import {
  addPasskey, canCreatePasskeys, defaultPasskeyName, listPasskeys, removePasskey, renamePasskey, usePasskeyForVault, type Passkey
} from '@/modules/passkeys'
import { recoveredAccount } from '@/modules/recovery'

const passkeys = ref<Passkey[]>()
const creatable = ref(false)
const busy = ref('')
const error = ref('')
const editing = ref<number>()
const draft = ref('')
const field = ref<HTMLInputElement[]>()

function details(passkey: Passkey) {
  const used = passkey.lastUsedAt ? `Last used ${ageOf(passkey.lastUsedAt) ?? 'just now'}` : 'Not used yet'
  const parts = [`Added ${ageOf(passkey.createdAt) ?? 'just now'}`, used, passkey.synced ? 'Synced' : 'This device only']
  if (passkey.unlocks) parts.push('Unlocks board accounts')
  return parts.join(' · ')
}

async function run(key: string, work: () => Promise<Passkey[] | undefined>) {
  busy.value = key
  error.value = ''
  try {
    const list = await work()
    if (list) passkeys.value = list
    return list !== undefined
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not reach the Tanaka server.'
    return false
  } finally {
    busy.value = ''
  }
}

async function edit(passkey: Passkey) {
  editing.value = passkey.id
  draft.value = passkey.name
  await nextTick()
  field.value?.[0]?.select()
}

async function save(passkey: Passkey) {
  const name = draft.value.trim()
  if (name === passkey.name) return (editing.value = undefined)
  if (await run(`rename-${passkey.id}`, () => renamePasskey(passkey.id, name))) editing.value = undefined
}

onMounted(async () => {
  creatable.value = await canCreatePasskeys()
  await run('load', listPasskeys)
})
</script>

<template>
  <p v-if="recoveredAccount" class="notice inset" role="status">
    You signed in with a recovery code, and other devices were signed out. Add a passkey on this device to sign in next time.
  </p>
  <SettingRow
    v-for="(passkey, index) in passkeys"
    :key="passkey.id"
    :name="index === 0 ? 'passkeys' : `passkey-${passkey.id}`"
    :label="passkey.name"
    :help="details(passkey)"
  >
    <form v-if="editing === passkey.id" class="passkey-rename" @submit.prevent="save(passkey)">
      <input
        ref="field"
        v-model="draft"
        aria-label="Passkey name"
        required
        maxlength="100"
        :disabled="busy !== ''"
        @keydown.esc.prevent="editing = undefined"
      >
      <button type="button" class="button button-m button-quiet" :disabled="busy !== ''" @click="editing = undefined">Cancel</button>
      <button type="submit" class="button button-m" :disabled="busy !== ''">Save</button>
    </form>
    <div v-else class="passkey-actions">
      <button
        v-if="passkey.prf && !passkey.unlocks"
        type="button"
        class="button button-m"
        :disabled="busy !== ''"
        @click="run(`vault-${passkey.id}`, usePasskeyForVault)"
      >
        Unlock board accounts
      </button>
      <button type="button" class="button button-m button-quiet" :disabled="busy !== ''" @click="edit(passkey)">Rename</button>
      <button
        type="button"
        class="button button-m button-quiet button-danger"
        :disabled="busy !== ''"
        @click="run(`remove-${passkey.id}`, () => removePasskey(passkey.id))"
      >
        Remove
      </button>
    </div>
  </SettingRow>
  <SettingRow
    v-if="creatable"
    :name="passkeys?.length ? 'passkey-add' : 'passkeys'"
    :label="passkeys?.length ? 'Another passkey' : 'Passkey'"
  >
    <button type="button" class="button button-m" :disabled="busy !== ''" @click="run('add', () => addPasskey(defaultPasskeyName()))">
      {{ busy === 'add' ? 'Waiting for the browser…' : 'Add a passkey' }}
    </button>
  </SettingRow>
  <SettingRow
    v-else-if="passkeys && !passkeys.length"
    name="passkeys"
    label="Passkey"
    help="This browser cannot create passkeys."
  />
  <p v-if="error" class="notice notice-error inset" role="alert">{{ error }}</p>
</template>

<style scoped>
.passkey-actions,
.passkey-rename {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.passkey-rename {
  flex: 1 1 18rem;
}

.passkey-rename input {
  flex: 1 1 10rem;
  min-width: 0;
}
</style>
