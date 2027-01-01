<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { controls, hoverDelay, holdDelay } from '@/modules/controls'
import { blurredRatings, hidePictureless, revealBlurred, startPage } from '@/modules/preferences'
import {
  autoOpenClearMatch,
  hasSauceNAOKey,
  imageSearchMode,
  loadServiceSecrets,
  removeSauceNAOKey,
  saveSauceNAOKey,
  type ImageSearchMode
} from '@/modules/reverseSearch'
import { ratingPreference, type SearchRating } from '@/modules/searchQuery'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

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

const modeLabels: Record<ImageSearchMode, string> = {
  hash: 'Hash only',
  danbooru: 'Danbooru',
  saucenao: 'SauceNAO'
}
const reverseModeOption = computed({
  get: () => modeLabels[imageSearchMode.value],
  set: (label: string) => {
    const found = (Object.entries(modeLabels) as [ImageSearchMode, string][]).find(([, text]) => text === label)
    if (found) imageSearchMode.value = found[0]
  }
})
const reverseModeHelp = computed(() => {
  switch (imageSearchMode.value) {
    case 'hash': return 'Checks exact MD5 hashes locally across your boards without uploading images.'
    case 'saucenao': return hasSauceNAOKey.value
      ? 'Uses exact MD5, connected Danbooru2 boards, and your SauceNAO key for multi-board & source lookup.'
      : 'Add your SauceNAO API key to enable SauceNAO lookup.'
    default: return 'Uses exact MD5 plus IQDB on your connected Danbooru2 boards.'
  }
})

const keyInput = ref('')
const keyBusy = ref(false)
const keyError = ref('')

onMounted(() => {
  if (auth.user) void loadServiceSecrets()
})

async function submitSauceNAOKey() {
  keyBusy.value = true
  keyError.value = ''
  try {
    await saveSauceNAOKey(keyInput.value)
    keyInput.value = ''
    imageSearchMode.value = 'saucenao'
  } catch (reason) {
    keyError.value = reason instanceof Error ? reason.message : 'Could not save the SauceNAO key.'
  } finally {
    keyBusy.value = false
  }
}

async function deleteSauceNAOKey() {
  keyBusy.value = true
  keyError.value = ''
  try {
    await removeSauceNAOKey()
  } catch (reason) {
    keyError.value = reason instanceof Error ? reason.message : 'Could not remove the SauceNAO key.'
  } finally {
    keyBusy.value = false
  }
}
</script>

<template>
  <section class="preferences-panel">
    <h2 class="section-title">Search &amp; filters</h2>
    <PreferencePanel title="Search">
      <SettingRow name="remember-ratings" label="Remember the last ratings"
        :help="remember ? 'New searches start with the ratings you searched last.' : undefined">
        <PreferenceChoice v-model="remember" label="Remember the last ratings" :options="[false, true]" />
      </SettingRow>
      <SettingRow v-if="!remember" name="ratings" label="Ratings for new searches"
        help="Favorites and albums start with every rating.">
        <RatingStrip v-model="startRatings" kind="include" class="start-ratings" />
      </SettingRow>
      <SettingRow name="hide-pictureless" label="Hide posts without an image"
        help="Applies to gallery results. Favorites, albums and pools still show them.">
        <PreferenceChoice v-model="hidePictureless" label="Hide posts without an image" :options="[false, true]" />
      </SettingRow>
      <SettingRow v-if="auth.isLoggedIn" name="start-page" label="Start page"
        help="Which gallery opens first on this device.">
        <PreferenceChoice v-model="startPage" label="Start page" :options="(['posts', 'feed'] as const)" :labels="{ posts: 'Posts', feed: 'Feed' }" />
      </SettingRow>
    </PreferencePanel>
    <PreferencePanel title="Image search">
      <SettingRow name="image-search-mode" label="Global image search" :help="reverseModeHelp">
        <PreferenceChoice v-model="reverseModeOption" label="Global image search"
          :options="['Hash only', 'Danbooru', 'SauceNAO'] as const" />
      </SettingRow>
      <SettingRow v-if="imageSearchMode === 'saucenao'" name="saucenao-key" label="SauceNAO API key" :help="auth.user
        ? 'Encrypted in your vault. Images are forwarded to SauceNAO through Tanaka only when you search.'
        : 'Sign in to store a personal SauceNAO API key in your vault.'">
        <div v-if="auth.user" class="saucenao-control">
          <div v-if="hasSauceNAOKey" class="saucenao-saved">
            <span class="saucenao-badge">Saved in vault</span>
            <button type="button" class="button button-quiet button-s" :disabled="keyBusy" @click="deleteSauceNAOKey">
              Remove
            </button>
          </div>
          <form v-else class="saucenao-form" @submit.prevent="submitSauceNAOKey">
            <input v-model="keyInput" type="password" class="field field-s saucenao-input"
              placeholder="Paste SauceNAO API key" autocomplete="off" :disabled="keyBusy">
            <button type="submit" class="button button-tonal button-s"
              :disabled="keyBusy || keyInput.trim().length < 8">
              Save
            </button>
          </form>
          <p v-if="keyError" class="saucenao-error">{{ keyError }}</p>
          <a v-if="!hasSauceNAOKey" class="saucenao-link" href="https://saucenao.com/user.php?page=search-api"
            target="_blank" rel="noopener noreferrer">Get a free API key on SauceNAO</a>
        </div>
      </SettingRow>
      <SettingRow name="image-search-auto-open" label="Open clear match automatically"
        help="Opens the post directly when there is one exact match or a single clear visual match.">
        <PreferenceChoice v-model="autoOpenClearMatch" label="Open clear match automatically"
          :options="[false, true]" />
      </SettingRow>
    </PreferencePanel>
    <PreferencePanel title="Thumbnails">
      <SettingRow name="blur" label="Blur ratings" help="Applies everywhere in the app.">
        <BlurCurtain v-model="blurredRatings" label="Blur ratings" :revealed="revealBlurred"
          :note="revealBlurred && blurredRatings.length ? 'Showing everything for now' : undefined"
          class="start-ratings" />
      </SettingRow>
      <SettingRow name="mouse" label="Reveal blurred images with a mouse"
        :help="controls.mouseReveal === 'Hold' ? 'Hold the left button for ' + holdDelay + ' ms. Release to blur again.' : undefined">
        <PreferenceChoice v-model="controls.mouseReveal" label="Mouse reveal"
          :options="['Off', 'Hold', 'Hover'] as const" />
      </SettingRow>
      <SettingRow name="backdrop" label="Show tags behind missing images">
        <PreferenceChoice v-model="controls.tagBackdrop" label="Show tags behind missing images"
          :options="[false, true]" />
      </SettingRow>
      <div class="inset">
        <SettingLink section="controls" panel="mouse" setting="hover" label="Hover delay" :value="hoverDelay + ' ms'" />
        <SettingLink section="controls" panel="touch" :setting="controls.hold === 'preview' ? 'reveal' : 'hold'"
          label="Reveal on touch and hold" :value="controls.hold === 'preview' && controls.reveal ? 'On' : 'Off'" />
      </div>
    </PreferencePanel>
  </section>
</template>

<style scoped>
.start-ratings {
  flex: 1 1 16rem;
  max-width: 20rem;
}

.saucenao-control {
  display: grid;
  gap: var(--space-1);
  flex: 1 1 16rem;
  max-width: 22rem;
}

.saucenao-form,
.saucenao-saved {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.saucenao-input {
  flex: 1 1 auto;
  min-width: 0;
}

.saucenao-badge {
  font-size: var(--type-control-s);
  color: hsl(var(--text-muted));
}

.saucenao-link {
  font-size: var(--type-control-xs, 0.8rem);
  margin-inline: var(--space-2);
  text-align: end;
}

.saucenao-error {
  margin: 0;
  font-size: var(--type-control-xs, 0.8rem);
  color: hsl(var(--link));
}
</style>
