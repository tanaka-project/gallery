<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { postComment } from '@/modules/boardAccounts'
import { addComment } from '@/modules/postComments'
import { replyQuote } from '@/modules/commentThreads'
import type { Board } from '@/modules/boards'
import type { PostComment } from '@/modules/safebooru'

// Writing a comment at the end of the comment section. A reply shows whom it
// answers as a chip; the quote Danbooru's reply button would write is added on
// sending, so the reply threads here and on the board. The draft is kept per
// post for the session; a failed send keeps it and shows the board's reason.

const props = defineProps<{ board: Board; postId: number; replyTo?: PostComment }>()
const emit = defineEmits<{ cancelReply: []; posted: [comment: PostComment] }>()

const fieldId = useId()
const errorId = useId()
const field = ref<HTMLTextAreaElement>()
const text = ref('')
const sending = ref(false)
const error = ref('')

const draftKey = computed(() => `tanaka-comment-draft:${props.board.key}/${props.postId}`)
function readDraft() {
  try {
    return sessionStorage.getItem(draftKey.value) ?? ''
  } catch {
    return ''
  }
}
function writeDraft(value: string) {
  try {
    if (value) sessionStorage.setItem(draftKey.value, value)
    else sessionStorage.removeItem(draftKey.value)
  } catch {
    // Without storage the draft lives as long as the page.
  }
}
watch(draftKey, () => {
  text.value = readDraft()
  error.value = ''
}, { immediate: true })
watch(text, writeDraft)

const sendKeys = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘ Enter' : 'Ctrl+Enter'
const canSend = computed(() => Boolean(text.value.trim()) && !sending.value)

async function send() {
  if (!canSend.value) return
  sending.value = true
  error.value = ''
  const board = props.board
  const postId = props.postId
  try {
    const body = (props.replyTo ? replyQuote(props.replyTo) : '') + text.value.trim()
    const comment = await postComment(board.key, postId, body)
    addComment(board, postId, comment)
    if (board.key === props.board.key && postId === props.postId) text.value = ''
    emit('posted', comment)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'The comment was not sent.'
  } finally {
    sending.value = false
  }
}

function keydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault()
    void send()
  }
}

async function focus() {
  await nextTick()
  field.value?.focus({ preventScroll: true })
  field.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}
defineExpose({ focus })
</script>

<template>
  <form class="composer" @submit.prevent="send">
    <label :for="fieldId" class="visually-hidden">{{ replyTo ? `Reply to ${replyTo.author}` : 'Add a comment' }}</label>
    <p v-if="replyTo" class="composer-reply">
      <span>Replying to <strong>{{ replyTo.author }}</strong></span>
      <button class="composer-reply-cancel" type="button" aria-label="Cancel the reply" title="Cancel the reply" @click="emit('cancelReply')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </p>
    <textarea
      :id="fieldId"
      ref="field"
      v-model="text"
      class="composer-field"
      rows="2"
      :placeholder="replyTo ? 'Write a reply' : 'Add a comment'"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="error ? errorId : undefined"
      @keydown="keydown"
    />
    <p v-if="error" :id="errorId" class="composer-error" role="alert">{{ error }}</p>
    <div class="composer-actions">
      <span class="composer-hint">DText · {{ sendKeys }} sends</span>
      <button class="button button-small button-primary" type="submit" :disabled="!canSend">
        {{ sending ? 'Sending…' : replyTo ? 'Reply' : 'Comment' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.composer { display: grid; gap: 0.45rem; margin-block-start: 0.8rem; }
.composer-reply {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 0.25rem;
  margin: 0;
  padding: 0.05rem 0.2rem 0.05rem 0.6rem;
  border-radius: 999px;
  background: hsl(var(--compl) / 35%);
  color: hsl(var(--text-muted));
  font-size: 0.75rem;
  font-weight: 600;
}
.composer-reply strong { color: #fff; }
.composer-reply-cancel {
  display: inline-grid;
  place-items: center;
  width: 1.3rem;
  height: 1.3rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: inherit;
  cursor: pointer;
  transition: background-color var(--dur-snap), color var(--dur-snap);
}
.composer-reply-cancel:is(:hover, :focus-visible) { background: hsl(var(--compl) / 60%); color: #fff; }
.composer-reply-cancel svg { width: 0.85rem; height: 0.85rem; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
.composer-field {
  min-height: 0;
  max-height: 14rem;
  padding: 0.5rem 0.75rem;
  font-size: 0.85rem;
  line-height: 1.5;
  resize: none;
  field-sizing: content;
}
.composer-error { margin: 0; color: hsl(var(--primary-text)); font-size: 0.8rem; }
.composer-actions { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
.composer-hint { color: hsl(var(--text-muted) / 70%); font-size: 0.72rem; }
@media (prefers-reduced-motion: reduce) { .composer-reply-cancel { transition: none; } }
</style>
