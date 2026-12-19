<script setup lang="ts">
import DeviceSessions from '@/components/deviceSessions.vue'
import AvatarSettings from '@/components/avatarSettings.vue'
import PasskeySettings from '@/components/passkeySettings.vue'
import RecoverySettings from '@/components/recoverySettings.vue'
import PasswordSettings from '@/components/passwordSettings.vue'
import { useAuthStore } from '@/stores/auth'
const auth = useAuthStore()
</script>

<template>
  <section class="preferences-panel">
    <h2 class="section-title">Account &amp; security</h2>
    <RouterLink v-if="!auth.user" class="button button-m" :to="{ name: 'signin', query: { redirect: $route.fullPath } }">Sign in</RouterLink>
    <template v-else>
      <PreferencePanel title="Account">
        <AvatarSettings />
        <SettingRow name="username" label="Username" :help="auth.user.name" />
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
      <PreferencePanel title="Account data" planned>
        <SettingRow name="export" label="Export account data" />
        <SettingRow name="delete" label="Delete account and data" />
      </PreferencePanel>
    </template>
  </section>
</template>
