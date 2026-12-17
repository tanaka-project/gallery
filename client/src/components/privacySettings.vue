<script setup lang="ts">
import { historySettings } from '@/modules/activity'
</script>

<template>
  <section class="preferences-panel">
    <h2 class="section-title">Privacy</h2>
    <PreferencePanel title="Save to Recents from this device">
      <SettingRow name="posts" label="Viewed posts &amp; context">
        <PreferenceChoice v-model="historySettings.post" label="Viewed posts &amp; context" :options="[false, true]" />
      </SettingRow>
      <SettingRow name="search" label="Searches">
        <PreferenceChoice v-model="historySettings.search" label="Searches" :options="[false, true]" />
      </SettingRow>
      <p class="inset page-subtitle">Turning these off won’t remove anything already in Recents.</p>
    </PreferencePanel>
    <PreferencePanel title="Private browsing" planned>
      <SettingRow name="private" label="Private session" help="Pause history and offline media storage until the session ends." />
    </PreferencePanel>
  </section>
</template>
