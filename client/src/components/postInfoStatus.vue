<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue'
import type { PostStatusDetail } from 'zen-bridge'
import type { Post } from '@/modules/safebooru'
import { parseDText } from '@/modules/dtext'
import { wikiTitle, type Board } from '@/modules/boards'
import { ageOf } from '@/modules/age'
import { openWikiKey } from '@/types/symbols'
import DText from '@/components/dtext.vue'

const props = defineProps<{ post: Post; board?: Board; boardKey: string; boardName: string }>()
const openWiki = inject(openWikiKey)

// Why a deleted or removed post is gone, from the board. The board may send the
// reason with the post or only on request, which can cost a request.
const statusDetail = ref<PostStatusDetail>()
const statusCard = computed(() => {
  const name = props.boardName
  switch (props.post.state) {
    case 'deleted': return { title: 'Deleted', fallback: `This post was deleted from ${name}. The board gave no reason.` }
    case 'banned': return { title: 'Removed', fallback: `This post was taken down from ${name}, for example at an artist's request. The board gave no reason.` }
    case 'hidden': return { title: 'Hidden', fallback: `${name} does not show this post to you.` }
    default: return undefined
  }
})
const statusBlocks = computed(() => {
  const reason = statusDetail.value?.reason?.trim()
  return reason && props.board ? parseDText(reason, props.board.base, props.board.family) : []
})
const statusAge = computed(() => ageOf(statusDetail.value?.createdAt))
const statusAgeLabel = computed(() => statusDetail.value?.createdAt ? new Date(statusDetail.value.createdAt).toLocaleString() : undefined)
watch(() => props.post, async (value) => {
  statusDetail.value = value?.statusDetail
  if (!value || !props.board || value.statusDetail || (value.state !== 'deleted' && value.state !== 'banned')) return
  const detail = await props.board.statusDetail(value).catch(() => undefined)
  if (props.post === value) statusDetail.value = detail
}, { immediate: true })
</script>

<template>
  <aside v-if="statusCard" class="status-card" :class="`is-${post.state}`" role="status">
    <header>
      <strong>{{ statusCard.title }}</strong>
      <time v-if="statusAge" :datetime="statusDetail?.createdAt" :data-tip="statusAgeLabel">{{ statusAge }}</time>
    </header>
    <DText
      v-if="statusBlocks.length"
      class="status-reason"
      :blocks="statusBlocks"
      :board="boardKey"
      :board-base="board?.base"
      :wiki-href="(title) => board?.wikiUrl(wikiTitle(title)) ?? '#'"
      @wiki="openWiki"
    />
    <p v-else>{{ statusCard.fallback }}</p>
  </aside>
</template>

<style scoped>
.status-card {
  --_ink: hsl(var(--neutral-light));
  margin-block-start: 0.75rem;
  padding: 0.7rem 0.9rem;
  border-radius: var(--radius-s);
  background: var(--fill-tint);
  color: var(--_ink);
  font-size: var(--type-body);
}
.status-card header { display: flex; align-items: baseline; gap: var(--space-2); }
.status-card strong { color: hsl(var(--link)); font-size: var(--type-body); }
.status-card time { color: hsl(var(--neutral-light)); font-size: var(--type-body); font-weight: 600; }
.status-card p, .status-card .status-reason { margin: 0.3rem 0 0; }
</style>
