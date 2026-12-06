<script setup lang="ts">
// Small glyphs for the tag tools and the wiki card, drawn like the gallery
// icons (round 2 px strokes) with the duotone fill of the page icons. Inline,
// so they take the control's colour.
defineProps<{ name: 'wiki' | 'add' | 'exclude' | 'search' }>()
</script>

<template>
  <svg class="tag-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <template v-if="name === 'search'">
      <circle cx="11" cy="11" r="7.5" fill="currentColor" fill-opacity="0.4" stroke="none" />
      <circle cx="11" cy="11" r="7.5" />
      <path d="M21 21l-4.6-4.6" />
    </template>
    <template v-else>
      <circle cx="12" cy="12" r="9.5" fill="currentColor" fill-opacity="0.4" stroke="none" />
      <circle cx="12" cy="12" r="9.5" />
      <template v-if="name === 'wiki'">
        <path d="M9.4 9.3a2.7 2.7 0 0 1 5.2 1c0 1.9-2.6 2.2-2.6 4" />
        <path d="M12 17.6v.01" stroke-width="2.4" />
      </template>
      <path v-else-if="name === 'add'" d="M12 7.5v9M7.5 12h9" />
      <path v-else d="M7.5 12h9" />
    </template>
  </svg>
</template>

<style scoped>
.tag-glyph { display: block; width: 1em; height: 1em; flex: none; overflow: visible; }
</style>
