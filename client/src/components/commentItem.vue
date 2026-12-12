<script setup lang="ts">
import { computed, inject, ref, useId } from 'vue'
import DText from '@/components/dtext.vue'
import { parseDText } from '@/modules/dtext'
import { useClamp } from '@/modules/clamp'
import { ageOf } from '@/modules/age'
import { wikiTitle, type Board } from '@/modules/boards'
import { hiddenScore, type ThreadComment } from '@/modules/commentThreads'
import { openWikiKey } from '@/types/symbols'
import { deleteComment } from '@/modules/boardAccounts'
import { markCommentDeleted } from '@/modules/postComments'
import type { PostComment } from '@/modules/safebooru'

// One comment in the facts card: the author, coloured by their board level
// when the board says it, its age and score, and the text clamped to three
// lines like the artist's commentary (four or fewer show whole). A deleted comment that has replies stays
// as one muted line; a comment Danbooru would hide for its score folds.

const props = defineProps<{
  item: ThreadComment
  board: Board
  postId: number
  /** The board account can write here: replies are offered. */
  canWrite?: boolean
  /** Written by the board account: it can be deleted. */
  mine?: boolean
  /** Just sent from here; it glows once. */
  fresh?: boolean
}>()
const emit = defineEmits<{ reply: [comment: PostComment] }>()

// Deleting asks once, in place, and the comment goes from the list when the
// board confirms it (or stays as "Deleted comment" above its replies).
const confirming = ref(false)
const deleting = ref(false)
const deleteError = ref('')
async function remove() {
  deleting.value = true
  deleteError.value = ''
  try {
    await deleteComment(props.board.key, comment.value.id)
    markCommentDeleted(props.board, props.postId, comment.value.id)
  } catch (reason) {
    deleteError.value = reason instanceof Error ? reason.message : 'The comment was not deleted.'
  } finally {
    deleting.value = false
    confirming.value = false
  }
}

const comment = computed(() => props.item.comment)
const body = ref<HTMLElement>()
const bodyId = useId()
const { expanded, overflows, setOpen } = useClamp(body, 3, 1.55)
const collapsed = computed(() => overflows.value && !expanded.value)
const unfolded = ref(false)
const folded = computed(() => !unfolded.value && (comment.value.score ?? 0) <= hiddenScore)

const blocks = computed(() => parseDText(props.item.body.trim(), props.board.base, props.board.family))
const quoteBlocks = computed(() => props.item.quote ? parseDText(props.item.quote.text, props.board.base, props.board.family) : [])
const wikiHref = (title: string) => props.board.wikiUrl(wikiTitle(title))
const openWiki = inject(openWikiKey, undefined)
const readWiki = (title: string, from: HTMLElement) => openWiki?.(title, from)

const age = computed(() => ageOf(comment.value.createdAt))
const exact = computed(() => comment.value.createdAt ? new Date(comment.value.createdAt).toLocaleString() : undefined)
const level = computed(() => comment.value.authorLevel?.toLowerCase().replace(/\s+/g, '-'))
const score = computed(() => comment.value.score ?? 0)
</script>

<template>
  <article class="comment" :class="{ 'is-open': expanded, 'is-fresh': fresh }">
    <p v-if="comment.deleted" class="comment-deleted">Deleted comment</p>
    <template v-else>
      <header class="comment-head">
        <span class="comment-author" :class="level && `level-${level}`" :data-tip="comment.authorLevel">{{ comment.author || 'Anonymous' }}</span>
        <span v-if="item.answers" class="comment-answers" :data-tip="`Replying to ${item.answers}`">@{{ item.answers }}</span>
        <span v-if="comment.sticky" class="comment-sticky">Pinned</span>
        <span class="comment-meta">
          <span v-if="score" class="comment-score" :class="{ 'is-down': score < 0 }" :data-tip="`Score ${score}`">
            <span class="comment-mark" aria-hidden="true" />{{ Math.abs(score) }}
          </span>
          <time v-if="age" :datetime="comment.createdAt" :data-tip="exact">{{ age }}</time>
        </span>
      </header>
      <button v-if="folded" class="comment-fold" type="button" @click="unfolded = true">
        Hidden for its low score. Show it
      </button>
      <template v-else>
        <details v-if="item.quote" class="comment-quote">
          <summary>Quoting {{ item.quote.author }}<svg class="comment-quote-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></summary>
          <DText :blocks="quoteBlocks" :board="board.key" :board-base="board.base" :wiki-href="wikiHref" @wiki="readWiki" />
        </details>
        <div :id="bodyId" ref="body" class="comment-body" :class="{ 'is-clamped': overflows && !expanded, 'is-fadable': overflows }">
          <DText v-if="blocks.length" :blocks="blocks" :board="board.key" :board-base="board.base" :wiki-href="wikiHref" @wiki="readWiki" />
          <!-- Over the text, so a tap anywhere on it opens it; links wait until it is open. -->
          <button
            v-if="collapsed"
            class="comment-more"
            type="button"
            aria-label="Show the whole comment"
            :aria-controls="bodyId"
            :aria-expanded="false"
            @click="setOpen(true)"
          />
        </div>
        <button
          v-if="overflows && expanded"
          class="comment-less"
          type="button"
          :aria-controls="bodyId"
          :aria-expanded="true"
          @click="setOpen(false)"
        >Show less</button>
        <div v-if="canWrite || mine" class="comment-actions">
          <template v-if="confirming">
            <span class="comment-confirm">Delete this comment?</span>
            <button class="comment-action is-danger" type="button" :disabled="deleting" @click="remove">{{ deleting ? 'Deleting…' : 'Delete' }}</button>
            <button class="comment-action" type="button" :disabled="deleting" @click="confirming = false">Keep</button>
          </template>
          <template v-else>
            <button v-if="canWrite" class="comment-action" type="button" @click="emit('reply', comment)">Reply</button>
            <button v-if="mine" class="comment-action" type="button" @click="confirming = true">Delete</button>
          </template>
        </div>
        <p v-if="deleteError" class="comment-error" role="alert">{{ deleteError }}</p>
      </template>
    </template>
  </article>
</template>

<style scoped>
.comment { font-size: var(--type-body); line-height: 1.55; overflow-wrap: anywhere; }
.comment-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0 0.45rem; margin-block-end: 0.1rem; }
.comment-author { font-weight: 700; color: #fff; }
/* Danbooru's level colours, in the app's tag colours. */
.comment-author.level-gold { color: var(--tag-meta); }
.comment-author.level-platinum { color: hsl(var(--text-muted)); }
.comment-author:is(.level-builder, .level-contributor, .level-approver) { color: var(--tag-copyright); }
.comment-author.level-moderator { color: var(--tag-character); }
.comment-author:is(.level-admin, .level-owner) { color: var(--tag-artist); }
.comment-answers { color: hsl(var(--link)); font-size: var(--type-control-m); font-weight: 600; }
.comment-sticky { color: var(--tag-meta); font-size: var(--type-control-s); font-weight: 700; }
.comment-meta {
  display: inline-flex;
  align-items: baseline;
  gap: 0.6rem;
  margin-inline-start: auto;
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
  white-space: nowrap;
}
.comment-score { display: inline-flex; align-items: center; gap: 0.2rem; align-self: center; color: var(--tag-character); font-weight: 700; }
.comment-score.is-down { color: hsl(var(--primary-dark)); }
.comment-mark {
  width: 0.85rem;
  height: 0.85rem;
  background: currentColor;
  -webkit-mask: url('@/assets/gallery/score.svg') center / contain no-repeat;
  mask: url('@/assets/gallery/score.svg') center / contain no-repeat;
}
.comment-score.is-down .comment-mark { transform: scaleY(-1); }
.comment-deleted, .comment-fold {
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  color: hsl(var(--text-muted));
  font: inherit;
  font-style: italic;
}
.comment-fold { cursor: pointer; text-align: start; }
.comment-fold:is(:hover, :focus-visible) { text-decoration: underline; }
.comment-quote { margin-block: 0.15rem 0.3rem; color: hsl(var(--text-muted)); }
.comment-quote summary {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.05rem 0.4rem 0.05rem 0.6rem;
  border-radius: 999px;
  background: hsl(var(--compl) / 35%);
  font-size: var(--type-control-s);
  font-weight: 600;
  cursor: pointer;
  list-style: none;
  transition: background-color var(--dur-snap), color var(--dur-snap);
}
.comment-quote summary:is(:hover, :focus-visible) { background: hsl(var(--compl) / 60%); color: #fff; }
.comment-quote summary:focus-visible { outline: 2px solid hsl(var(--primary-light)); outline-offset: 2px; }
.comment-quote-chevron {
  width: 0.95rem;
  height: 0.95rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform var(--dur-snap);
}
.comment-quote[open] .comment-quote-chevron { transform: rotate(180deg); }
html.reduce-motion .comment-quote summary, html.reduce-motion .comment-quote-chevron { transition: none; }
.comment-quote summary::-webkit-details-marker { display: none; }
.comment-quote[open] summary { margin-block-end: 0.3rem; }
.comment-quote > :deep(.dtext) {
  padding-inline-start: 0.7rem;
  border-inline-start: 2px solid hsl(var(--compl) / 60%);
}
.comment-body { position: relative; }
.comment-body.is-clamped { max-height: calc(3 * 1.55em); overflow: hidden; }
/* The third line fades out, and the fade melts away as the text opens, as in
   the artist's commentary. */
.comment-body.is-fadable {
  --comment-fade: 1.55em;
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - var(--comment-fade)), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - var(--comment-fade)), transparent);
  transition: --comment-fade var(--dur-glide) var(--ease-out-soft);
}
.comment.is-open .comment-body.is-fadable { --comment-fade: 0px; }
/* Paragraph gaps would make the three lines uneven; they return once it is
   open. They follow the open state, not the clamp, so the measurement that
   decides the clamp does not change when the clamp turns off. */
.comment:not(.is-open) .comment-body :deep(.dtext > * + *), .comment:not(.is-open) .comment-body :deep(.dtext-runs > * + *) { margin-block-start: 0; }
.comment-more {
  position: absolute;
  inset: 0;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.comment-more:focus-visible { outline: 2px solid hsl(var(--primary-light)); outline-offset: 2px; border-radius: var(--radius-s); }
.comment-less {
  margin-block-start: 0.15rem;
  padding: 0.2rem 0;
  border: 0;
  background: none;
  color: hsl(var(--text-muted));
  font: inherit;
  font-size: var(--type-control-m);
  font-weight: 600;
  cursor: pointer;
}
.comment-less:is(:hover, :focus-visible) { text-decoration: underline; }
html.reduce-motion .comment-body.is-fadable { transition: none; }
.comment-actions { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.2rem 0.9rem; margin-block-start: 0.15rem; }
.comment-action {
  padding: 0.15rem 0;
  border: 0;
  background: none;
  color: hsl(var(--text-muted));
  font: inherit;
  font-size: var(--type-control-s);
  font-weight: 600;
  cursor: pointer;
}
.comment-action:is(:hover, :focus-visible) { color: #fff; text-decoration: underline; }
.comment-action.is-danger { color: hsl(var(--danger)); }
.comment-action:disabled { opacity: 0.55; cursor: default; text-decoration: none; }
.comment-confirm { color: hsl(var(--danger)); font-size: var(--type-control-s); font-weight: 600; }
.comment-error { margin: 0.2rem 0 0; color: hsl(var(--danger)); font-size: var(--type-meta); }
/* A comment just sent glows once, so the eye finds where it landed. */
.comment.is-fresh { border-radius: var(--radius-s); animation: comment-fresh 1.6s var(--ease-out-soft); }
@keyframes comment-fresh {
  from { background: hsl(var(--primary-light) / 22%); box-shadow: 0 0 0 0.35rem hsl(var(--primary-light) / 22%); }
  to { background: hsl(var(--primary-light) / 0%); box-shadow: 0 0 0 0.35rem hsl(var(--primary-light) / 0%); }
}
html.reduce-motion .comment.is-fresh { animation-duration: 0.01s; }
</style>

<style>
@property --comment-fade { syntax: '<length>'; inherits: false; initial-value: 0px; }
</style>
