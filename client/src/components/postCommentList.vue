<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CommentItem from '@/components/commentItem.vue'
import { commentThreads } from '@/modules/commentThreads'
import type { Board } from '@/modules/boards'
import type { PostComments } from '@/modules/safebooru'

// The comments at the end of the facts card, as conversations: replies sit one
// level in under the comment their thread started with. Threads run in the
// order of their newest comment, so the latest talk is at the bottom, next to
// where it was when the card opened. A long list starts with the newest few
// and the earlier ones open above them. Pinned threads always show first.

const props = defineProps<{ board: Board; postId: number; comments: PostComments }>()

const shownAtFirst = 5
const threads = computed(() => commentThreads(props.comments.comments))
const showAll = ref(false)
watch(() => [props.board.key, props.postId], () => { showAll.value = false })

const sizeOf = (thread: { replies: unknown[] }) => 1 + thread.replies.length
const total = computed(() => threads.value.reduce((sum, thread) => sum + sizeOf(thread), 0))

// From the newest thread back until a few comments show; at least one thread.
const firstShown = computed(() => {
  const list = threads.value
  let index = list.length
  let count = 0
  while (index > 0 && (count < shownAtFirst || index === list.length)) {
    const thread = list[index - 1]
    if (count && count + sizeOf(thread) > shownAtFirst + 2) break
    count += sizeOf(thread)
    index--
  }
  return index
})
const pinned = computed(() => threads.value.filter((thread) => thread.root.comment.sticky))
const shown = computed(() => {
  if (showAll.value) return threads.value
  const recent = threads.value.slice(firstShown.value)
  return [...pinned.value.filter((thread) => !recent.includes(thread)), ...recent]
})
const earlier = computed(() => total.value - shown.value.reduce((sum, thread) => sum + sizeOf(thread), 0))
</script>

<template>
  <section v-if="threads.length" class="comments" aria-label="Comments">
    <h3 class="comments-title">Comments</h3>
    <button v-if="earlier > 0" class="comments-earlier" type="button" @click="showAll = true">
      Show {{ earlier }} earlier {{ earlier === 1 ? 'comment' : 'comments' }}
    </button>
    <ol class="comments-threads">
      <li v-for="thread in shown" :key="thread.root.comment.id" class="comments-thread">
        <CommentItem :item="thread.root" :board="board" />
        <ol v-if="thread.replies.length" class="comments-replies">
          <li v-for="reply in thread.replies" :key="reply.comment.id">
            <CommentItem :item="reply" :board="board" />
          </li>
        </ol>
      </li>
    </ol>
    <p v-if="comments.capped" class="comments-capped">The board has more comments than Tanaka reads at once.</p>
  </section>
</template>

<style scoped>
.comments { margin-block-start: 0.6rem; padding-block-start: 0.6rem; border-block-start: 1px solid hsl(var(--text-muted) / 15%); }
.comments-title { margin: 0 0 0.4rem; color: hsl(var(--text-muted)); font-size: 0.85rem; font-weight: 600; }
.comments-threads, .comments-replies { margin: 0; padding: 0; list-style: none; }
.comments-thread + .comments-thread { margin-block-start: 0.6rem; padding-block-start: 0.6rem; border-block-start: 1px solid hsl(var(--text-muted) / 10%); }
.comments-replies {
  display: grid;
  gap: 0.55rem;
  margin-block-start: 0.5rem;
  padding-inline-start: 0.75rem;
  border-inline-start: 2px solid hsl(var(--compl) / 55%);
}
.comments-earlier, .comments-capped {
  margin: 0 0 0.6rem;
  padding: 0;
  border: 0;
  background: none;
  color: hsl(var(--text-muted));
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
}
.comments-earlier { cursor: pointer; }
.comments-earlier:is(:hover, :focus-visible) { text-decoration: underline; }
.comments-capped { margin: 0.6rem 0 0; font-weight: 400; }
</style>
