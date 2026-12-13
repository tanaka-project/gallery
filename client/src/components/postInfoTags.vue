<script setup lang="ts">
import { toRef } from 'vue'
import { displayTag } from '@/modules/searchQuery'
import { galleryLink } from '@/modules/boards'
import { useTagSearchLinks } from '@/modules/tagSearchLinks'
import TagGlyph from '@/components/tagGlyph.vue'

const props = withDefaults(defineProps<{
  groups: { key: string; label: string; tags: string[] }[]
  boardKey: string
  /** The add and exclude buttons beside each tag. */
  tools?: boolean
}>(), { tools: true })
const emit = defineEmits<{ wiki: [tag: string, category: string, from: HTMLElement] }>()
const tagSearch = useTagSearchLinks(toRef(props, 'boardKey'))

function searchLabel(tag: string, excluded: boolean) {
  const state = tagSearch.state(tag)
  if (excluded) return state === -1 ? 'Stop excluding from search' : 'Exclude from search'
  return state === 1 ? 'Remove from search' : 'Add to search'
}
</script>

<template>
  <section v-for="group in groups" :key="group.key" class="tag-group" :aria-labelledby="`tags-${group.key}`">
    <h3 :id="`tags-${group.key}`" class="tag-category-title">{{ group.label }}</h3>
    <ul class="post-tags">
      <li v-for="tag in group.tags" :key="tag" :class="`tag-${group.key}`">
        <button
          class="button button-quiet button-icon button-xs tag-tool tag-wiki-open"
          type="button"
          :aria-label="`${group.key === 'artist' ? 'Artist info' : 'Wiki'}: ${displayTag(tag)}`"
          :data-tip="group.key === 'artist' ? 'Artist info' : 'Wiki'"
          aria-haspopup="dialog"
          @click="emit('wiki', tag, group.key, $event.currentTarget as HTMLElement)"
        ><TagGlyph :name="group.key === 'artist' ? 'info' : 'wiki'" /></button>
        <RouterLink class="tag-name" :to="galleryLink(boardKey, { tags: tag })">{{ displayTag(tag) }}</RouterLink>
        <span v-if="tools" class="tag-tools button-group">
          <RouterLink
            class="button button-quiet button-icon button-xs tag-tool"
            :class="{ 'is-on': tagSearch.state(tag) === 1 }"
            :to="tagSearch.link(tag, false)"
            :aria-label="`${searchLabel(tag, false)}: ${displayTag(tag)}`"
            :data-tip="searchLabel(tag, false)"
          ><TagGlyph name="add" /></RouterLink>
          <RouterLink
            class="button button-quiet button-icon button-xs tag-tool"
            :class="{ 'is-on': tagSearch.state(tag) === -1 }"
            :to="tagSearch.link(tag, true)"
            :aria-label="`${searchLabel(tag, true)}: ${displayTag(tag)}`"
            :data-tip="searchLabel(tag, true)"
          ><TagGlyph name="exclude" /></RouterLink>
        </span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
a { color: inherit; }
.post-tags {
  padding: 0;
  list-style: none;
}
.post-tags a:hover { text-decoration: underline; }
.tag-group + .tag-group { margin-block-start: 1rem; }
.tag-group .tag-category-title { margin-block-end: 0.2rem; }
.post-tags { margin: 0; }
.post-tags li { display: flex; align-items: center; gap: var(--space-2); margin-block: 0.15rem; }
.post-tags .tag-name { flex: 1; min-width: 0; padding-block: 0.25rem; text-decoration: none; font-weight: 700; overflow-wrap: anywhere; }
/* Wiki before the name, add and exclude after it: quiet beside the tag,
   clear on its row's hover. */
.tag-tool {
  color: hsl(var(--neutral-light) / 72%);
  font-size: 1.05rem;
  opacity: 0.8;
}
.tag-wiki-open { margin-inline-start: -0.35rem; }
.post-tags li:is(:hover, :focus-within) .tag-tool,
.tag-tool.is-on { opacity: 1; }
.tag-tool:is(:hover, :focus-visible) { color: hsl(var(--neutral-light)); }
.tag-tool.is-on { color: var(--ink-tint); }
@media (hover: none) { .tag-tool { opacity: 1; } }
</style>
