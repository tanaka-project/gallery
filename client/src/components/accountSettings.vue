<script setup lang="ts">
import { ref } from 'vue'
import { requestConfirmation, withConfirmation } from '@/modules/confirmIdentity'
import { tanakaRequest } from '@/modules/tanakaApi'
import { discardAccountWrites } from '@/modules/outbox'
import DeviceSessions from '@/components/deviceSessions.vue'
import AvatarSettings from '@/components/avatarSettings.vue'
import PasskeySettings from '@/components/passkeySettings.vue'
import RecoverySettings from '@/components/recoverySettings.vue'
import PasswordSettings from '@/components/passwordSettings.vue'
import { useAuthStore } from '@/stores/auth'
const auth = useAuthStore()
const busy = ref(false)
const deleting = ref<number>()
const error = ref('')

async function run(action: 'export' | 'delete') {
  const id = auth.user?.id
  if (!id || busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (action === 'delete') {
      if (deleting.value !== id) return
      if (await requestConfirmation(id)) await discardAccountWrites(id)
      return
    }
    const archive = await withConfirmation(() =>
      tanakaRequest('/account/export', 'POST', undefined, auth.csrfToken))
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' }))
    link.download = 'tanaka-account.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Could not reach Tanaka.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="preferences-panel">
    <h2 class="section-title">Account &amp; security</h2>
    <RouterLink v-if="!auth.user" class="button button-m" :to="{ name: 'signin', query: { redirect: $route.fullPath } }">Sign in</RouterLink>
    <template v-else>
      <PreferencePanel title="Account">
        <AvatarSettings />
        <PasswordSettings />
      </PreferencePanel>
      <PreferencePanel title="Passkeys">
        <PasskeySettings />
      </PreferencePanel>
      <PreferencePanel title="Recovery codes">
        <RecoverySettings />
      </PreferencePanel>
      <PreferencePanel title="Signed-in devices">
        <DeviceSessions />
      </PreferencePanel>
      <PreferencePanel title="Account data">
        <SettingRow name="export" label="Export account data"
          help="The JSON file includes your saved history and device IP addresses. Keep it private. Passwords and keys are excluded.">
          <button class="button button-m button-quiet" :disabled="busy" @click="run('export')">Download JSON</button>
        </SettingRow>
        <SettingRow v-if="deleting !== auth.user.id" name="delete" label="Delete account and data">
          <button class="button button-m button-quiet button-danger" :disabled="busy" @click="deleting = auth.user.id">Delete…</button>
        </SettingRow>
        <SettingRow v-else name="delete" :label="'Permanently delete ' + (auth.user.email || auth.user.name) + '?'"
          help="You’ll lose your Tanaka data, including unsynced changes and every album you own, even for other members. Posts you added to others’ albums stay without your name. Board accounts and their favorites stay intact. This can’t be undone.">
          <button class="button button-m button-quiet" :disabled="busy" @click="deleting = undefined">Cancel</button>
          <button class="button button-m button-danger" :disabled="busy" @click="run('delete')">Verify to delete…</button>
        </SettingRow>
        <p v-if="error" class="notice notice-error inset" role="alert">{{ error }}</p>
      </PreferencePanel>
    </template>
  </section>
</template>
