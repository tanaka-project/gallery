<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CommentItem from '@/components/commentItem.vue'
import CommentComposer from '@/components/commentComposer.vue'
import { commentThreads } from '@/modules/commentThreads'
import { commentAccount } from '@/modules/boardAccounts'
import type { Board } from '@/modules/boards'
import type { PostComment, PostComments } from '@/modules/safebooru'
import { useAuthStore } from '@/stores/auth'

// The comments at the end of the facts card, as conversations: replies sit one
// level in under the comment their thread started with. Threads run in the
// order of their newest comment, so the latest talk is at the bottom, next to
// where it was when the card opened. A long list starts with the newest few
// and the earlier ones open above them. Pinned threads always show first.
// With a connected Danbooru2 account the section ends in a composer, each
// comment offers Reply, and the account's own comments offer Delete.

const props = defineProps<{ board: Board; postId: number; comments: PostComments }>()

const shownAtFirst = 5
const threads = computed(() => commentThreads(props.comments.comments))
const showAll = ref(false)
const replyTo = ref<PostComment>()
const fresh = ref<number>()
const composer = ref<InstanceType<typeof CommentComposer>>()
watch(() => [props.board.key, props.postId], () => {
  showAll.value = false
  replyTo.value = undefined
  fresh.value = undefined
})

const auth = useAuthStore()
const account = computed(() => commentAccount(props.board.key))
/** A Tanaka user on a Danbooru2 board without an account here could connect one. */
const couldConnect = computed(() => !account.value && Boolean(auth.user) && props.board.family === 'danbooru2' && !props.board.aggregate)
const isMine = (comment: PostComment) => Boolean(account.value) && (
  comment.authorId !== undefined
    ? comment.authorId === account.value!.userId
    : comment.author.toLowerCase() === account.value!.username.toLowerCase())

function reply(comment: PostComment) {
  replyTo.value = comment
  void composer.value?.focus()
}
function posted(comment: PostComment) {
  replyTo.value = undefined
  fresh.value = comment.id
}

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
  <section v-if="threads.length || account || couldConnect" class="comments" aria-label="Comments">
    <h3 class="comments-title">Comments</h3>
    <button v-if="earlier > 0" class="comments-earlier" type="button" @click="showAll = true">
      Show {{ earlier }} earlier {{ earlier === 1 ? 'comment' : 'comments' }}
    </button>
    <ol class="comments-threads">
      <li v-for="thread in shown" :key="thread.root.comment.id" class="comments-thread">
        <CommentItem
          :item="thread.root"
          :board="board"
          :post-id="postId"
          :can-write="Boolean(account)"
          :mine="isMine(thread.root.comment)"
          :fresh="fresh === thread.root.comment.id"
          @reply="reply"
        />
        <ol v-if="thread.replies.length" class="comments-replies">
          <li v-for="answer in thread.replies" :key="answer.comment.id">
            <CommentItem
              :item="answer"
              :board="board"
              :post-id="postId"
              :can-write="Boolean(account)"
              :mine="isMine(answer.comment)"
              :fresh="fresh === answer.comment.id"
              @reply="reply"
            />
          </li>
        </ol>
      </li>
    </ol>
    <p v-if="comments.capped" class="comments-capped">The board has more comments than Tanaka reads at once.</p>
    <CommentComposer
      v-if="account"
      ref="composer"
      :board="board"
      :post-id="postId"
      :reply-to="replyTo"
      @cancel-reply="replyTo = undefined"
      @posted="posted"
    />
    <p v-else-if="couldConnect" class="comments-connect">
      <RouterLink :to="{ name: 'profile/preference', hash: '#boards' }">Connect your account</RouterLink> to comment here.
    </p>
  </section>
</template>

<style scoped>
.comments { margin-block-start: 0.6rem; padding-block-start: 0.6rem; border-block-start: 1px solid hsl(var(--text-muted) / 15%); }
.comments-title { margin: 0 0 0.4rem; color: hsl(var(--text-muted)); font-size: var(--type-body); font-weight: 600; }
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
  font-size: var(--type-control-m);
  font-weight: 600;
}
.comments-earlier { cursor: pointer; }
.comments-earlier:is(:hover, :focus-visible) { text-decoration: underline; }
.comments-capped { margin: 0.6rem 0 0; font-weight: 400; }
.comments-connect { margin: 0.7rem 0 0; color: hsl(var(--text-muted)); font-size: var(--type-meta); }
</style>
