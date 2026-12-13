<script setup lang="ts">
import { controls, hoverDelay, holdDelay } from '@/modules/controls'
</script>

<template>
  <section class="preferences-panel">
    <h2 class="section-title">Content &amp; filters</h2>
    <PreferencePanel title="Thumbnails">
      <SettingRow name="mouse" label="Reveal blurred images with a mouse"
        :help="controls.mouseReveal === 'Hold' ? 'Hold the left button for ' + holdDelay + ' ms. Release to blur again.' : undefined">
        <PreferenceChoice v-model="controls.mouseReveal" label="Mouse reveal" :options="['Off', 'Hold', 'Hover'] as const" />
      </SettingRow>
      <SettingRow name="backdrop" label="Show tags behind missing images">
        <PreferenceChoice v-model="controls.tagBackdrop" label="Show tags behind missing images" :options="[false, true]" />
      </SettingRow>
      <div class="inset">
        <SettingLink section="controls" panel="mouse" setting="hover" label="Hover delay" :value="hoverDelay + ' ms'" />
        <SettingLink section="controls" panel="touch" :setting="controls.hold === 'preview' ? 'reveal' : 'hold'"
          label="Reveal on touch and hold" :value="controls.hold === 'preview' && controls.reveal ? 'On' : 'Off'" />
      </div>
    </PreferencePanel>
    <PreferencePanel title="Filtering" planned>
      <SettingRow name="blacklist" label="Tag blacklist" help="Hide or blur posts matching any blocked tag across all boards." />
      <SettingRow name="deleted" label="Deleted posts" help="Hide removed posts or keep a placeholder in results." />
      <SettingRow name="media" label="Media types" help="Choose which images, animations and videos appear in results." />
      <SettingRow name="exceptions" label="Board exceptions" help="Override the global filters for individual boards." />
    </PreferencePanel>
  </section>
</template>
