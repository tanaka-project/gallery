<script setup lang="ts">
import { computed } from 'vue'
import { indexSavedPosts, tagIndex } from '@/modules/favoriteSearch'

// Over a search of saved posts: some posts' tags have not reached Tanaka
// yet, so the search cannot find them. While the background reading runs
// it says so; once it stopped with posts left, it offers another round.
const props = defineProps<{ count: number; kind: 'favorite' | 'post' }>()
const noun = computed(() => props.count === 1 ? props.kind : props.kind + 's')
</script>

<template>
  <p class="notice untagged-notice" role="status">
    <template v-if="tagIndex.running">
      <Loader />
      Tanaka is still reading the tags of {{ count }} {{ noun }}. They join the search as she goes.
    </template>
    <template v-else>
      Tanaka couldn’t read the tags of {{ count }} {{ noun }}, so the search may miss {{ count === 1 ? 'it' : 'them' }}.
      <button type="button" class="button button-m" @click="indexSavedPosts">Try again</button>
    </template>
  </p>
</template>

<style scoped>
.untagged-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  margin-block-end: var(--space-4);
}

.untagged-notice .button { margin: 0; }
</style>
