<script setup lang="ts">
import { computed, ref, toRef } from 'vue'
import { useRouter } from 'vue-router'
import { displayTag } from '@/modules/searchQuery'
import { galleryLink } from '@/modules/boards'
import { useTagSearchLinks } from '@/modules/tagSearchLinks'
import { announce } from '@/modules/shortcuts'
import ContextMenu from '@/components/contextMenu.vue'

const props = withDefaults(defineProps<{
  groups: { key: string; label: string; tags: string[] }[]
  boardKey: string
  /** The add and exclude buttons beside each tag. */
  tools?: boolean
}>(), { tools: true })
const emit = defineEmits<{ wiki: [tag: string, category: string, from: HTMLElement] }>()
const router = useRouter()
const tagSearch = useTagSearchLinks(toRef(props, 'boardKey'))

const tagMenu = ref<InstanceType<typeof ContextMenu>>()
const menuTag = ref<{ tag: string; category: string; from: HTMLElement }>()
const menuTagHref = computed(() => (menuTag.value ? router.resolve(galleryLink(props.boardKey, { tags: menuTag.value.tag })).href : ''))

function openTagMenu(event: MouseEvent, category: string, tag: string) {
  const from = (event.currentTarget as HTMLElement)
  if (!tagMenu.value?.open(event)) return
  menuTag.value = { tag, category, from }
}

async function copyTag(tag: string) {
  try {
    await navigator.clipboard.writeText(tag)
    announce(`Copied ${displayTag(tag)}`)
  } catch {
    announce('Could not copy to clipboard.')
  }
}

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
      <li v-for="tag in group.tags" :key="tag" :class="`tag-${group.key}`" @contextmenu="openTagMenu($event, group.key, tag)">
        <button
          class="button button-quiet button-icon button-xs tag-tool tag-wiki-open"
          type="button"
          :aria-label="`${group.key === 'artist' ? 'Artist info' : 'Wiki'}: ${displayTag(tag)}`"
          :data-tip="group.key === 'artist' ? 'Artist info' : 'Wiki'"
          aria-haspopup="dialog"
          @click="emit('wiki', tag, group.key, $event.currentTarget as HTMLElement)"
        ><Icon :name="group.key === 'artist' ? 'ui-circle-info' : 'ui-circle-help'" /></button>
        <RouterLink class="tag-name" :to="galleryLink(boardKey, { tags: tag })">{{ displayTag(tag) }}</RouterLink>
        <span v-if="tools" class="tag-tools button-group">
          <RouterLink
            class="button button-quiet button-icon button-xs tag-tool"
            :class="{ 'is-on': tagSearch.state(tag) === 1 }"
            :to="tagSearch.link(tag, false)"
            :aria-label="`${searchLabel(tag, false)}: ${displayTag(tag)}`"
            :data-tip="searchLabel(tag, false)"
          ><Icon name="ui-plus" /></RouterLink>
          <RouterLink
            class="button button-quiet button-icon button-xs tag-tool"
            :class="{ 'is-on': tagSearch.state(tag) === -1 }"
            :to="tagSearch.link(tag, true)"
            :aria-label="`${searchLabel(tag, true)}: ${displayTag(tag)}`"
            :data-tip="searchLabel(tag, true)"
          ><Icon name="ui-minus" /></RouterLink>
        </span>
      </li>
    </ul>
  </section>

  <ContextMenu ref="tagMenu" :label="menuTag ? displayTag(menuTag.tag) : 'Tag actions'">
    <template v-if="menuTag">
      <p class="tag-category-title pop-menu-label" :class="`tag-${menuTag.category}`" aria-hidden="true">{{ displayTag(menuTag.tag) }}</p>
      <a
        :href="menuTagHref"
        target="_blank"
        rel="noopener noreferrer"
        class="list-row pop-menu-item"
        role="menuitem"
      >
        <Icon name="ui-external-link" class="ctx-glyph" />
        Open in new tab
      </a>
      <RouterLink
        v-if="tools"
        :to="tagSearch.link(menuTag.tag, false)"
        class="list-row pop-menu-item"
        role="menuitem"
      >
        <Icon name="ui-plus" class="ctx-glyph" />
        {{ searchLabel(menuTag.tag, false) }}
      </RouterLink>
      <RouterLink
        v-if="tools"
        :to="tagSearch.link(menuTag.tag, true)"
        class="list-row pop-menu-item"
        role="menuitem"
      >
        <Icon name="ui-minus" class="ctx-glyph" />
        {{ searchLabel(menuTag.tag, true) }}
      </RouterLink>
      <button
        type="button"
        class="list-row pop-menu-item"
        role="menuitem"
        @click="emit('wiki', menuTag.tag, menuTag.category, menuTag.from)"
      >
        <Icon :name="menuTag.category === 'artist' ? 'ui-circle-info' : 'ui-circle-help'" class="ctx-glyph" />
        {{ menuTag.category === 'artist' ? 'Artist info' : 'Wiki' }}
      </button>
      <button
        type="button"
        class="list-row pop-menu-item"
        role="menuitem"
        @click="copyTag(menuTag.tag)"
      >
        <Icon name="ui-copy" class="ctx-glyph" />
        Copy tag
      </button>
    </template>
  </ContextMenu>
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
  color: hsl(var(--text-muted));
  opacity: 0.8;
}
.tag-wiki-open { margin-inline-start: -0.35rem; }
.post-tags li:is(:hover, :focus-within) .tag-tool,
.tag-tool.is-on { opacity: 1; }
.tag-tool:is(:hover, :focus-visible) { color: hsl(var(--neutral-light)); }
.tag-tool.is-on { color: var(--ink-tint); }
@media (hover: none) { .tag-tool { opacity: 1; } }
</style>
