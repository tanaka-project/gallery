<script setup lang="ts">
import VaultPassword from '@/components/vaultPassword.vue'
import { lockVault, requestUnlock, resetVault, startVault, vaultState } from '@/modules/vault'
import { withConfirmation } from '@/modules/confirmIdentity'
import { createRecoveryCodes } from '@/modules/recovery'
import { useAuthStore } from '@/stores/auth'
import { ref } from 'vue'
const auth = useAuthStore()
const confirmingReset = ref(false)
const resetting = ref(false)
const resetError = ref('')

// A password account starts its new vault at the next unlock; one without a
// password starts it here, and gets new recovery codes for it.
async function startOver() {
  const user = auth.user
  if (!user) return
  resetting.value = true
  resetError.value = ''
  try {
    await withConfirmation(() => resetVault(user.id, auth.csrfToken))
    confirmingReset.value = false
    if (!user.hasPassword) {
      await startVault(user.id)
      await createRecoveryCodes()
    }
  } catch (reason) {
    resetError.value = reason instanceof Error ? reason.message : 'Could not reset the board accounts.'
  } finally {
    resetting.value = false
  }
}
</script>

<template>
  <PreferencePanel v-if="auth.user" title="Vault security">
    <SettingRow name="vault" label="Board credentials">
      <button v-if="vaultState === 'locked'" class="button button-m" @click="requestUnlock()">Unlock</button>
      <button v-else class="button button-m" @click="lockVault(auth.user.id)">Lock now</button>
    </SettingRow>
    <VaultPassword v-if="vaultState !== 'locked'" />
    <!-- When nothing opens the vault any more, the only way on is a new one -->
    <SettingRow
      v-if="vaultState === 'locked'"
      name="reset"
      label="Start over"
      :help="confirmingReset
        ? 'Disconnect every board account and end your recovery codes? You connect the boards again afterwards.'
        : 'If nothing opens your board accounts any more.'"
    >
      <div v-if="confirmingReset" class="reset-actions">
        <button type="button" class="button button-m button-quiet" :disabled="resetting" @click="confirmingReset = false">Keep</button>
        <button type="button" class="button button-m button-quiet button-danger" :disabled="resetting" @click="startOver">
          {{ resetting ? 'Resetting…' : 'Reset board accounts' }}
        </button>
      </div>
      <button v-else type="button" class="button button-m button-quiet button-danger" @click="confirmingReset = true">Start over</button>
    </SettingRow>
    <p v-if="resetError" class="notice notice-error inset" role="alert">{{ resetError }}</p>
  </PreferencePanel>
  <PreferencePanel title="Automatic locking" planned>
    <SettingRow name="timeout" label="Auto-lock vault" help="Lock saved board credentials after a period of inactivity." />
  </PreferencePanel>
</template>

<style scoped>
.reset-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
