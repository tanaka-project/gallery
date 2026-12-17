<script setup lang="ts">
import { computed } from 'vue'
import { controls, hoverDelay, holdDelay } from '@/modules/controls'
import { ratingPreference, type SearchRating } from '@/modules/searchQuery'

// A board search without chosen ratings starts from the last ones searched,
// or from a fixed choice while Remember is off.
const remember = computed({
  get: () => ratingPreference.value.remember,
  // Turning it on starts from the fixed choice, so nothing changes at once.
  set: (on: boolean) => {
    const current = ratingPreference.value
    ratingPreference.value = { ...current, remember: on, last: on ? [...current.ratings] : current.last }
  }
})
const startRatings = computed({
  get: () => ratingPreference.value.ratings,
  set: (ratings: SearchRating[]) => { ratingPreference.value = { ...ratingPreference.value, ratings } }
})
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
    <PreferencePanel title="Search">
      <SettingRow name="remember-ratings" label="Remember the last ratings"
        :help="remember ? 'New searches start with the ratings you searched last.' : undefined">
        <PreferenceChoice v-model="remember" label="Remember the last ratings" :options="[false, true]" />
      </SettingRow>
      <SettingRow v-if="!remember" name="ratings" label="Ratings for new searches"
        help="Favorites and albums start with every rating.">
        <RatingStrip v-model="startRatings" kind="include" class="start-ratings" />
      </SettingRow>
    </PreferencePanel>
    <PreferencePanel title="Filtering" planned>
      <SettingRow name="blacklist" label="Tag blacklist" help="Hide or blur posts matching any blocked tag across all boards." />
      <SettingRow name="deleted" label="Deleted posts" help="Hide removed posts or keep a placeholder in results." />
      <SettingRow name="media" label="Media types" />
      <SettingRow name="exceptions" label="Board exceptions" help="Override the global filters for individual boards." />
    </PreferencePanel>
  </section>
</template>

<style scoped>
.start-ratings {
  flex: 1 1 16rem;
  max-width: 20rem;
}
</style>
