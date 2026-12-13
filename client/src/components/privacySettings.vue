<script setup lang="ts">
import DeviceSessions from '@/components/deviceSessions.vue'
import PasskeySettings from '@/components/passkeySettings.vue'
import RecoverySettings from '@/components/recoverySettings.vue'
import PasswordSettings from '@/components/passwordSettings.vue'
import { historySettings } from '@/modules/activity'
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
  <section class="preferences-panel">
    <h2 class="section-title">Privacy &amp; security</h2>
    <PreferencePanel title="Save to Recents from this device">
      <SettingRow name="posts" label="Viewed posts">
        <PreferenceChoice v-model="historySettings.post" label="Viewed posts" :options="[false, true]" />
      </SettingRow>
      <SettingRow name="search" label="Searches">
        <PreferenceChoice v-model="historySettings.search" label="Searches" :options="[false, true]" />
      </SettingRow>
    </PreferencePanel>
    <PreferencePanel title="Board credentials">
      <SettingRow name="vault" label="Vault" :help="auth.user ? undefined : 'Sign in to manage saved board credentials.'">
        <RouterLink v-if="!auth.user" class="button button-m" :to="{ name: 'signin', query: { redirect: $route.fullPath } }">Sign in</RouterLink>
        <button v-else-if="vaultState === 'locked'" class="button button-m" @click="requestUnlock()">Unlock</button>
        <button v-else class="button button-m" @click="lockVault(auth.user.id)">Lock now</button>
      </SettingRow>
      <!-- When nothing opens the vault any more, the only way on is a new one -->
      <SettingRow
        v-if="auth.user && vaultState === 'locked'"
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
    <PreferencePanel title="Privacy" planned>
      <SettingRow name="private" label="Private session" help="Pause history and offline media storage until the session ends." />
      <SettingRow name="timeout" label="Auto-lock vault" help="Lock saved board credentials after a period of inactivity." />
    </PreferencePanel>
    <PreferencePanel v-if="auth.user" title="Passkeys">
      <PasskeySettings />
    </PreferencePanel>
    <PreferencePanel v-if="auth.user" title="Email and passwords">
      <PasswordSettings />
    </PreferencePanel>
    <PreferencePanel v-if="auth.user" title="Recovery codes">
      <RecoverySettings />
    </PreferencePanel>
    <PreferencePanel v-if="auth.user" title="Signed-in devices">
      <DeviceSessions />
    </PreferencePanel>
    <PreferencePanel title="Account security" planned>
      <SettingRow name="export" label="Export account data" />
      <SettingRow name="delete" label="Delete account and data" />
    </PreferencePanel>
  </section>
</template>

<style scoped>
.reset-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
