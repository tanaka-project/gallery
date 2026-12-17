<script setup lang="ts">
import { computed } from 'vue'
import { indexSavedPosts, tagIndex } from '@/modules/favoriteSearch'

// Saved posts whose tags have not reached Tanaka yet cannot be found by a
// search. While the background reading runs, this shows how far it got;
// once it stopped with posts left, it offers another round.
const props = defineProps<{ count: number; kind: 'favorite' | 'post'; filtered: boolean }>()
// Favorites count down as they are read; an album shows its own count.
const left = computed(() => tagIndex.running && props.kind === 'favorite' ? tagIndex.favorites : props.count)
const noun = computed(() => left.value === 1 ? props.kind : props.kind + 's')
const done = computed(() => Math.max(0, tagIndex.total - tagIndex.waiting))
</script>

<template>
  <div class="notice untagged-notice" role="status">
    <template v-if="tagIndex.running">
      <p>
        <Loader />
        Tanaka is reading the tags of {{ left }} {{ noun }}{{ filtered ? ', so the search may still miss some' : ' for search' }}.
      </p>
      <progress v-if="tagIndex.total" :max="tagIndex.total" :value="done" :aria-label="`${done} of ${tagIndex.total} read`" />
    </template>
    <p v-else>
      Tanaka couldn’t read the tags of {{ left }} {{ noun }}, so the search may miss {{ left === 1 ? 'it' : 'them' }}.
      <button type="button" class="button button-m" @click="indexSavedPosts">Try again</button>
    </p>
  </div>
</template>

<style scoped>
.untagged-notice {
  display: grid;
  gap: var(--space-2);
  margin-block-end: var(--space-4);
}

.untagged-notice p {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  margin: 0;
}

.untagged-notice .button { margin: 0; }

/* A thin sunset bar on the track fill, like the slider's. */
progress {
  width: min(100%, 20rem);
  height: 0.35rem;
  margin-inline: auto;
  border: 0;
  border-radius: 999px;
  background: var(--fill-track);
  box-shadow: var(--sunk);
  overflow: hidden;
  appearance: none;
}

progress::-webkit-progress-bar { background: var(--fill-track); }
progress::-webkit-progress-value { background: linear-gradient(to bottom, var(--g-top), var(--g-bot)); border-radius: 999px; }
progress::-moz-progress-bar { background: linear-gradient(to bottom, var(--g-top), var(--g-bot)); border-radius: 999px; }
</style>
