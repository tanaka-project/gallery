<script setup lang="ts">
import DeviceSessions from '@/components/deviceSessions.vue'
import PasskeySettings from '@/components/passkeySettings.vue'
import RecoverySettings from '@/components/recoverySettings.vue'
import PasswordSettings from '@/components/passwordSettings.vue'
import { historySettings } from '@/modules/activity'
import { lockVault, requestUnlock, vaultState } from '@/modules/vault'
import { useAuthStore } from '@/stores/auth'
const auth = useAuthStore()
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
    </PreferencePanel>
    <PreferencePanel title="Privacy" planned>
      <SettingRow name="private" label="Private session" help="Pause history and offline media storage until the session ends." />
      <SettingRow name="timeout" label="Auto-lock vault" help="Lock saved board credentials after a period of inactivity." />
    </PreferencePanel>
    <PreferencePanel v-if="auth.user" title="Passkeys">
      <PasskeySettings />
    </PreferencePanel>
    <PreferencePanel v-if="auth.user" title="Passwords">
      <PasswordSettings />
    </PreferencePanel>
    <PreferencePanel v-if="auth.user" title="Recovery codes">
      <RecoverySettings />
    </PreferencePanel>
    <PreferencePanel v-if="auth.user" title="Signed-in devices">
      <DeviceSessions />
    </PreferencePanel>
    <PreferencePanel title="Account security" planned>
      <SettingRow name="signin" label="Two-factor authentication" />
      <SettingRow name="export" label="Export account data" />
      <SettingRow name="delete" label="Delete account and data" />
    </PreferencePanel>
  </section>
</template>
