<script setup lang="ts">
import { reduceMotion } from '@/modules/interfaceSettings'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { postComment } from '@/modules/boardAccounts'
import { addComment } from '@/modules/postComments'
import { replyQuote } from '@/modules/commentThreads'
import type { Board } from '@/modules/boards'
import type { PostComment } from '@/modules/safebooru'
import { controls } from '@/modules/controls'
import { keyCaps } from '@/modules/shortcuts'
import sendIcon from '@/assets/gallery/send.svg'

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

const sendKeys = keyCaps('mod+Enter')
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
  field.value?.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'instant' : 'smooth' })
}
defineExpose({ focus })
</script>

<template>
  <form class="composer" @submit.prevent="send">
    <label :for="fieldId" class="visually-hidden">{{ replyTo ? `Reply to ${replyTo.author}` : 'Add a comment' }}</label>
    <p v-if="replyTo" class="composer-reply">
      <span>Replying to <strong>{{ replyTo.author }}</strong></span>
      <button class="composer-reply-cancel" type="button" aria-label="Cancel the reply" data-tip="Cancel the reply" @click="emit('cancelReply')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </p>
    <div class="composer-box">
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
    <!-- Inside the field, as in chat apps; it lights up once there is something to send. -->
    <button
      class="button button-icon button-tiny composer-send"
      :class="{ 'button-primary': canSend, 'is-sending': sending }"
      type="submit"
      :disabled="!canSend"
      :aria-label="replyTo ? 'Send the reply' : 'Send the comment'"
      data-shortcut="submit"
      :data-tip="sending ? 'Sending…' : replyTo ? 'Send the reply' : 'Send the comment'"
    ><img :src="sendIcon" alt=""></button>
    </div>
    <p v-if="error" :id="errorId" class="composer-error" role="alert">{{ error }}</p>
    <p class="composer-hint"><template v-if="controls.hints && controls.keyboard"><kbd v-for="cap in sendKeys" :key="cap">{{ cap }}</kbd> to send · </template>DText formatting</p>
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
  font-size: var(--type-control-s);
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
.composer-box {
  /* The send button sits this far inside the field's edge, and the field's
     corners are the button's radius plus it, so the two curves are concentric. */
  --send-inset: 0.25rem;
  position: relative;
}
.composer-field {
  display: block;
  box-sizing: border-box;
  /* One line is exactly as tall as the button and its inset on both sides,
     so the text and the button share a centre line; longer text grows the
     field and the button stays in the bottom corner. */
  min-height: calc(var(--size-s) + 2 * var(--send-inset));
  max-height: 14rem;
  padding-block: calc((var(--size-s) + 2 * var(--send-inset) - 2px - 1.5em) / 2);
  padding-inline: calc(var(--field-inset) - 1px) calc(var(--size-s) + var(--send-inset) + 0.5rem);
  border-radius: calc(var(--size-s) / 2 + var(--send-inset));
  font-size: var(--type-field);
  line-height: 1.5;
  resize: none;
  field-sizing: content;
}
.composer-error { margin: 0; color: hsl(var(--danger)); font-size: var(--type-meta); }
.composer-send { position: absolute; inset-block-end: var(--send-inset); inset-inline-end: var(--send-inset); }
.composer-send img { width: 0.9rem; height: 0.9rem; transform: translateX(0.05rem); }
.composer-send:disabled img { opacity: 0.5; }
.composer-send.is-sending img { animation: composer-sending 0.9s ease-in-out infinite alternate; }
@keyframes composer-sending { to { transform: translateX(0.3rem); opacity: 0.4; } }
.composer-hint { display: flex; align-items: center; gap: 0.25rem; margin: 0 var(--field-inset); color: hsl(var(--text-muted) / 80%); font-size: var(--type-meta); }
.composer-hint kbd { font-size: 0.68rem; }
html.reduce-motion .composer-reply-cancel { transition: none; }
html.reduce-motion .composer-send.is-sending img { animation: none; opacity: 0.5; }
</style>
