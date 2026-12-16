<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { createRecoveryCodes, remainingCodes } from '@/modules/recovery'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const remaining = ref<number>()
const busy = ref(false)
const error = ref('')

const help = computed(() => {
  if (remaining.value === undefined) return undefined
  if (remaining.value > 0) return `${remaining.value} of 10 left. Creating new codes invalidates the old ones.`
  // Without a password, the codes are the only way back without a passkey.
  return auth.user?.hasPassword ? 'None yet.' : 'You have no recovery codes. Create some in case you lose your passkeys.'
})

async function create() {
  busy.value = true
  error.value = ''
  try {
    const left = await createRecoveryCodes()
    if (left !== undefined) remaining.value = left
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not create recovery codes.'
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  remaining.value = await remainingCodes().catch(() => undefined)
})
</script>

<template>
  <SettingRow name="recovery" label="Recovery codes" :help="help">
    <button type="button" class="button button-m" :disabled="busy || remaining === undefined" @click="create">
      {{ remaining ? 'Create new codes' : 'Create codes' }}
    </button>
  </SettingRow>
  <p v-if="error" class="notice notice-error inset" role="alert">{{ error }}</p>
</template>
