<script setup lang="ts">
import { computed } from 'vue'
import { commentaryOpen, factsMode, originalFirst, relationsMode, tagOrder, tagSearchTools, hiddenActions, visibleActions, type InfoBlockId } from '@/modules/postViewer'
import { tagCategories } from '@/modules/tagCategories'
import type { Post } from '@/modules/safebooru'
import sample from '@/assets/twilight.svg'
import actualSize from '@/assets/gallery/actual-size.svg'

defineProps<{ id: InfoBlockId }>()

// Only local data. No board is supplied to components that fetch on mount.
const post: Post = {
  id: 12345, md5: '', rating: 'safe', state: 'active', hasChildren: true,
  votes: { up: 86, down: -2, score: 84 },
  files: { preview: sample, sample, full: sample },
  dimensions: { width: 1200, height: 1200 },
  tagCount: { all: 0 }, tags: { all: [] }
}
// The expanded sample shows the vote breakdown in place of the total.
const factsPost = computed(() => factsMode.value === 'always'
  ? { ...post, votes: { ...post.votes, score: Number.NaN } }
  : post)
const family = {
  complete: true, siblings: [],
  children: [1, 2, 3].map(offset => ({ ...post, id: post.id + offset, hasChildren: false }))
}
const list = { title: 'Search results', icon: 'page-posts', index: 2, total: 8, hasMore: false }
const groups = computed(() => tagOrder.value.map((key, index) => ({
  key, label: tagCategories.find(category => category.key === key)!.label,
  tags: [key + '_sample', ...(index === 0 ? ['second_tag'] : [])]
})))
</script>

<template>
  <div class="sample" inert aria-hidden="true">
    <template v-if="id === 'actions'">
      <PostInfoTools :post="post" :image="sample" :full="sample" :video="false"
        :step-action="{ label: 'Show at full size', icon: actualSize, shortcut: 'post-native' }"
        :quality="originalFirst ? { state: 'original', label: 'Original' } : { state: 'sample', label: 'Sample' }" quality-toggle />
      <PostInfoActions preview :ids="visibleActions" :overflow-ids="hiddenActions" :post-id="post.id" board-key="preview" board-name="" :sync-favorites="false" />
    </template>
    <PostNavigation v-else-if="id === 'navigation'" :post="post" board-key="preview" :list="list" />
    <template v-else-if="id === 'information'">
      <div class="commentary-ghost">
        <i v-for="line in commentaryOpen ? 7 : 4" :key="line" />
      </div>
      <PostInfoOrigin :post-id="post.id" board-name="Example board" />
      <PostInfoFacts :post="factsPost" :mode="factsMode" />
    </template>
    <template v-else-if="id === 'relations'">
      <PostRelations :post="post" board-key="preview" :preset="family" :mode="relationsMode" />
    </template>
    <template v-else>
      <PostInfoTags :groups="groups" board-key="preview" :tools="tagSearchTools" />
    </template>
  </div>
</template>

<style scoped>
/* A miniature of the real blocks, scaled down: its gaps are part of the
   drawing, not the spacing scale. */
.sample { pointer-events: none; user-select: none; zoom: 0.8; }
.commentary-ghost { display: grid; gap: 0.75rem; margin-bottom: 1.25rem; }
.commentary-ghost i, .sample :deep(:is(.nav-title, .origin-name, .tag-name)::before) {
  content: '';
  display: block;
  background: currentColor;
  opacity: 0.24;
  height: 0.65rem;
  border-radius: 1rem;
}
.commentary-ghost i:first-child { width: 54%; height: 1rem; }
.commentary-ghost i:last-child { width: 68%; }
.sample :deep(:is(.nav-title, .origin-name, .tag-name)) { font-size: 0; }
.sample :deep(.origin-name::before) { width: 6rem; }
.sample :deep(.nav-title::before) { width: min(9rem, 90%); }
.sample :deep(.tag-name::before) { width: 60%; opacity: 0.65; }
.sample :deep(.tag-group:nth-child(even) .tag-name::before) { width: 38%; }
.sample :deep(.post-tags li:nth-child(even) .tag-name::before) { width: 80%; }
</style>
