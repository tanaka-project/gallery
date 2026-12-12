<script setup lang="ts">
import { computed, ref, shallowRef, useId, watch } from 'vue'
import type { Board } from '@/modules/boards'
import type { Post, PostComments } from '@/modules/safebooru'
import { commentsVersion, knownComments, loadComments, visibleCount } from '@/modules/postComments'
import PostCommentList from '@/components/postCommentList.vue'

const props = withDefaults(defineProps<{ post: Post; board?: Board; source?: URL; mode?: 'collapsed' | 'always' }>(), { mode: 'collapsed' })

const factsOpen = ref(false)
// Always visible: no pill, and the card stays open without animating.
const flat = computed(() => props.mode === 'always')
const open = computed(() => flat.value || factsOpen.value)
const factsId = useId()
const ratingName = computed(() => props.post.rating ? props.post.rating[0].toUpperCase() + props.post.rating.slice(1) : '')
// The comments were asked for beside the post; a count that arrives later still shows.
const comments = shallowRef<PostComments>()
watch(() => [props.board, props.post.id, commentsVersion.value] as const, ([selected, id], _, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  if (!selected || id === undefined) {
    comments.value = undefined
    return
  }
  const known = knownComments(selected, id)
  comments.value = known.value
  if (!known.known) void loadComments(selected, id).then((value) => { if (current) comments.value = value })
}, { immediate: true })
const commentCount = computed(() => visibleCount(comments.value))
const commentCountText = computed(() => comments.value?.capped ? `${commentCount.value}+` : String(commentCount.value))
const factsLabel = computed(() => {
  const value = props.post
  const parts = [
    Number.isFinite(value.votes.score) ? `Score ${value.votes.score}` : '',
    commentCount.value ? `${commentCountText.value} ${commentCount.value === 1 ? 'comment' : 'comments'}` : '',
    value.rating ? `${value.rating} rating` : ''
  ].filter(Boolean)
  return `${parts.join(', ') || 'Details'}. ${factsOpen.value ? 'Hide details' : 'Show details'}`
})
</script>

<template>
  <div v-if="!flat" class="post-facts">
    <button
      class="button glass button-small facts-pill"
      type="button"
      :aria-expanded="factsOpen"
      :aria-controls="factsId"
      :aria-label="factsLabel"
      :data-tip="factsOpen ? 'Hide details' : 'Show details'"
      @click="factsOpen = !factsOpen"
    >
      <span v-if="Number.isFinite(post.votes.score)" class="fact fact-score">
        <span class="mark mark-score" aria-hidden="true" /><span>{{ post.votes.score }}</span>
      </span>
      <span v-if="commentCount" class="fact fact-comments">
        <span class="mark mark-comment" aria-hidden="true" /><span>{{ commentCountText }}</span>
      </span>
      <span v-if="post.rating" class="fact fact-rating" :class="`rating-${post.rating}`">
        <Icon :name="`rating-${post.rating}`" size="1.65rem" thickness="1.6" />
      </span>
      <svg class="facts-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <a v-if="source" class="facts-source" :href="source.href" target="_blank" rel="noopener noreferrer" :data-tip="source.href" data-shortcut="post-source">
      <span class="facts-source-text"><bdi>{{ source.hostname.replace(/^www\./, '') }}</bdi></span><span class="mark mark-source" role="img" aria-label="Source" />
    </a>
  </div>
  <div :id="factsId" class="facts-detail" :class="{ 'is-open': open, 'is-flat': flat }" :inert="!open">
    <div class="facts-clip">
    <div class="facts-card">
    <dl class="facts-list">
      <div v-if="flat && source" class="facts-row">
        <dt>Source</dt>
        <dd class="fact-source">
          <a class="facts-source" :href="source.href" target="_blank" rel="noopener noreferrer" :data-tip="source.href" data-shortcut="post-source">
            <span class="facts-source-text"><bdi>{{ source.hostname.replace(/^www\./, '') }}</bdi></span><span class="mark mark-source" role="img" aria-label="Source" />
          </a>
        </dd>
      </div>
      <div v-if="flat && Number.isFinite(post.votes.score)" class="facts-row">
        <dt>Score</dt>
        <dd class="fact-score"><span class="mark mark-score" aria-hidden="true" />{{ post.votes.score }}</dd>
      </div>
      <div v-if="post.rating" class="facts-row">
        <dt>Rating</dt>
        <dd :class="`rating-${post.rating}`"><Icon :name="`rating-${post.rating}`" size="1.45rem" thickness="1.6" />{{ ratingName }}</dd>
      </div>
      <div v-if="Number.isFinite(post.votes.up) && Number.isFinite(post.votes.down)" class="facts-row">
        <dt>Votes</dt>
        <dd>
          <span class="fact-up" data-tip="Upvotes"><span class="mark mark-score" aria-hidden="true" />{{ post.votes.up }}</span>
          <span class="fact-down" data-tip="Downvotes"><span class="mark mark-score is-down" aria-hidden="true" />{{ Math.abs(post.votes.down) }}</span>
        </dd>
      </div>
    </dl>
    <PostCommentList v-if="board && comments" :board="board" :post-id="post.id" :comments="comments" />
    </div>
    </div>
  </div>
</template>

<style scoped>
.post-facts {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.9rem;
  margin-block-start: 0.75rem;
}
/* The glass pill keeps its width; the source gives way and loses the start of its domain. */
.facts-pill { --_fill: hsl(var(--compl) / 45%); flex: none; gap: 0.9rem; padding-inline: 0.9rem 0.7rem; }
.fact { display: inline-flex; align-items: center; gap: 0.3rem; font-weight: 700; }
.fact-score { color: var(--tag-character); }
.fact-rating { --chip: var(--rating-safe); color: hsl(var(--chip)); }
/* The button's icon rule would shrink the glyph to the text size. */
.fact-rating svg { width: 1.35rem; height: 1.35rem; }
.fact-rating.rating-sensitive, .facts-card .rating-sensitive { --chip: var(--rating-sensitive); }
.fact-rating.rating-questionable, .facts-card .rating-questionable { --chip: var(--rating-questionable); }
.fact-rating.rating-explicit, .facts-card .rating-explicit { --chip: var(--rating-explicit); }
.facts-chevron {
  width: 1.1rem;
  height: 1.1rem;
  margin-inline-start: -0.35rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform var(--dur-snap, var(--dur-snap));
}
.facts-pill[aria-expanded='true'] .facts-chevron { transform: rotate(180deg); }
/* An icon painted in the surrounding text colour. */
.mark {
  display: inline-block;
  width: 1.1rem;
  height: 1.1rem;
  flex: none;
  background: currentColor;
  -webkit-mask: var(--mark) center / contain no-repeat;
  mask: var(--mark) center / contain no-repeat;
}
.mark-score { --mark: url('@/assets/gallery/score.svg'); }
.mark-source { --mark: url('@/assets/gallery/source.svg'); }
.mark-comment { --mark: url('@/assets/gallery/comment.svg'); }
.mark.is-down { transform: scaleY(-1); }
/* The card grows below the pill so the source link stays in view. The height
   animates as a grid row; the padding lives inside the clip so it grows with it,
   and the rows fade and rise in a beat after the space opens, and fade out first. */
.facts-detail {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows var(--dur-glide) var(--ease-out-soft);
}
.facts-detail.is-open { grid-template-rows: 1fr; }
/* The clip reaches 0.75rem past the column on each side, with the content
   padded back in, so the glow of a lit control at the edge (the comment send
   button) is not cut off while the text stays aligned. */
.facts-clip { min-height: 0; margin-inline: -0.75rem; padding-inline: 0.75rem; overflow: hidden; contain: layout; }
.facts-list { margin: 0; }
.facts-card {
  margin: 0;
  padding-block-start: 0.75rem;
  opacity: 0;
  transform: translateY(-0.3rem);
  transition: opacity var(--dur-snap) var(--ease-out-soft), transform var(--dur-snap) var(--ease-out-soft);
}
.facts-detail.is-open .facts-card {
  opacity: 1;
  transform: none;
  transition: opacity var(--dur-glide) var(--ease-out-soft) 60ms, transform var(--dur-glide) var(--ease-out-soft) 60ms;
}
.facts-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding-block: 0.3rem; font-size: var(--type-body); }
.facts-row dt { color: hsl(var(--text-muted)); font-weight: 600; }
.facts-row dd { display: inline-flex; align-items: center; gap: 1rem; margin: 0; font-weight: 700; }
.facts-row dd[class*='rating-'] { gap: 0.4rem; color: hsl(var(--chip, var(--rating-safe))); }
.fact-up, .fact-down { display: inline-flex; align-items: center; gap: 0.3rem; }
.fact-up { color: var(--tag-character); }
.fact-down { color: hsl(var(--primary-dark)); }
html.reduce-motion .facts-detail, html.reduce-motion .facts-card, html.reduce-motion .facts-detail.is-open .facts-card { transition: none; }
.facts-source {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  flex: 0 1 auto;
  min-width: 0;
  color: hsl(var(--link));
  font-weight: 600;
  text-decoration: none;
}
.facts-source:is(:hover, :focus-visible) .facts-source-text { text-decoration: underline; }
/* Right-to-left puts the ellipsis at the start; bdi keeps the domain itself in order. */
.facts-source-text { min-width: 0; overflow: hidden; direction: rtl; text-overflow: ellipsis; white-space: nowrap; }
.facts-row dd.fact-source { min-width: 0; }
.facts-detail.is-flat, .facts-detail.is-flat .facts-card { transition: none; }
.facts-detail.is-flat .facts-card { padding-block-start: 0.5rem; }
</style>
