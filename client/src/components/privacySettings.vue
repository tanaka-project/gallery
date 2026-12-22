<script setup lang="ts">
import { privateSession } from '@/modules/browsing'
import { historySettings } from '@/modules/activity'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>

<template>
  <section class="preferences-panel">
    <h2 class="section-title">Privacy</h2>
    <PreferencePanel v-if="auth.isLoggedIn" title="Private browsing">
      <SettingRow name="private" icon="mode-mask" label="Private session" help="Pause Recents and offline saves in this tab until you turn this off or close the tab. Browser history and favorites still work as usual.">
        <PreferenceChoice v-model="privateSession" label="Private session" :options="[false, true]" />
      </SettingRow>
    </PreferencePanel>
    <PreferencePanel title="Save to Recents from this device">
      <SettingRow name="posts" label="Viewed posts &amp; context">
        <PreferenceChoice v-model="historySettings.post" label="Viewed posts &amp; context" :options="[false, true]" />
      </SettingRow>
      <SettingRow name="search" label="Searches">
        <PreferenceChoice v-model="historySettings.search" label="Searches" :options="[false, true]" />
      </SettingRow>
      <p class="inset page-subtitle">Turning these off won’t remove anything already in Recents.</p>
    </PreferencePanel>
  </section>
</template>
