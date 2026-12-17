<script setup lang="ts">
import { computed, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useWindowSize } from '@vueuse/core'
import { galleryLink, poolLink } from '@/modules/boards'
import { tileLift } from '@/modules/galleryLayout'
import { vPostPeek, loosePeek } from '@/modules/postPeekLink'
import { activityPostLink, boardLabel, type Visit } from '@/modules/activity'
import { albumItemKey } from '@/modules/albums'
import { activePostTransition, galleryHandoff, gallerySequence, plainClick, transitionPost } from '@/modules/galleryNavigation'
import { shownBlurredRatings } from '@/modules/preferences'
import type { Post as Picture } from '@/modules/safebooru'
import { historyView, narrowTimeline, timelineHeight, timelineLayout, timelineSquare } from '@/modules/timeline'
import { Fidelity } from '@/types/common'

const props = defineProps<{
  visits: Visit[]
  posts: Record<string, Picture>
  editing: boolean
  busy: boolean
  now: Date
}>()
defineEmits<{
  remove: [visit: string]
  pin: [search: NonNullable<Visit['search']>]
  removeSearch: [id: number]
}>()
const { width } = useWindowSize()
watch([timelineHeight, timelineLayout, timelineSquare], () => loosePeek.value?.dismiss())
const route = useRoute()
const router = useRouter()
const sources: Record<string, string> = {
  posts: 'Posts', favorites: 'Favorites', album: 'Album', 'shared-album': 'Shared album',
  pool: 'Pool', recents: 'Recents', direct: 'Viewed posts'
}
function destination(v: Visit) {
  const first = v.posts[0]
  switch (v.source) {
    case 'favorites': return { name: 'favorites' }
    case 'album': return v.sourceId ? { name: 'album', params: { id: v.sourceId } } : { name: 'albums' }
    case 'shared-album': return v.shareToken ? { name: 'shared-album', params: { token: v.shareToken } } : undefined
    case 'pool': return first && v.sourceId ? poolLink(first.board, v.sourceId) : { name: 'pools' }
    case 'posts': return first && galleryLink(first.board)
    case 'direct': return first && activityPostLink(first)
  }
}
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const items = computed(() => {
  const today = new Date(props.now)
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  return props.visits.map(v => {
    const at = new Date(v.at)
    const tiles = v.posts.map(item => ({
      item, post: props.posts[albumItemKey(item)], key: 'visit-post-' + item.id, location: activityPostLink(item)
    }))
    return {
      key: v.visit, tiles, time: clock.format(at),
      link: destination(v),
      day: at >= today ? 'Today' : at >= yesterday ? 'Yesterday' : at.toLocaleDateString(undefined, { dateStyle: 'medium' }),
      title: v.title ?? sources[v.source] ?? 'Viewed posts',
      board: v.source === 'pool' && v.posts.length ? boardLabel(v.posts[0].board) : v.title ? sources[v.source] : '',
      ratios: tiles.map(({ post }) => {
        const d = post?.dimensions
        return d && d.width > 0 && d.height > 0 ? d.width / d.height : 1
      })
    }
  })
})

async function openPost(event: MouseEvent, index: number, position: number) {
  if (!plainClick(event)) return
  const { tiles } = items.value[index]
  const { item, post, key, location } = tiles[position]
  if (!post) return
  event.preventDefault()
  const returnTo = route.fullPath
  const scrollTop = window.scrollY
  galleryHandoff.value = { post, board: item.board, tileKey: key, returnTo, scrollTop, fromKeyboard: event.detail === 0 }
  // Neighbours belong to the same visit even when another visit contains
  // the same board/post pair.
  const list = tiles.flatMap(t => t.post ? [{ post: t.post, board: t.item.board, key: t.key, location: t.location }] : [])
  gallerySequence.value = {
    returnTo, posts: () => list, more: () => false, hasMore: () => false, scrollTopFor: () => scrollTop
  }
  activePostTransition.value = post.id
  await nextTick()
  void transitionPost(() => router.push(location)).catch(() => {})
}
</script>

<template>
  <TimelineList :items :beside="!narrowTimeline && timelineLayout === 'Side by side'" :height="timelineHeight" :square="timelineSquare">
    <template #context="{ index }">
      <!-- The visit's head is one row: its time, what was open and the
           remove button light together and hang into the margin, so the
           text lines up with the rail's dot. -->
      <ul v-if="visits[index].search" class="visit-head">
        <RecentSearch class="visit-row" timeline :search="visits[index].search!" :now="now.getTime()" :editing :busy :selected="false"
          @pin="$emit('pin', visits[index].search!)" @remove="$emit('removeSearch', visits[index].search!.id)">
          <template #lead><span class="list-meta"><time :datetime="visits[index].at">{{ items[index].time }}</time></span></template>
          <template #end><button v-if="editing" class="button button-danger button-quiet button-icon button-m" aria-label="Remove visit"
            data-tip="Remove visit" :disabled="busy" @click="$emit('remove', items[index].key)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7" /></svg>
          </button></template>
        </RecentSearch>
      </ul>
      <div v-else class="visit-head">
        <div class="list-row visit-row">
          <button v-if="!editing && visits[index].source === 'recents'" class="list-main" @click="historyView = 'Posts'">
            <span class="list-meta"><time :datetime="visits[index].at">{{ items[index].time }}</time> {{ items[index].board }}</span>
            <span class="list-title">Recents</span>
          </button>
          <component :is="editing || !items[index].link ? 'span' : 'RouterLink'" v-else class="list-main" :to="editing ? undefined : items[index].link">
            <span class="list-meta"><time :datetime="visits[index].at">{{ items[index].time }}</time> {{ items[index].board }}</span>
            <span class="list-title">{{ items[index].title }}</span>
          </component>
          <button v-if="editing" class="button button-danger button-quiet button-icon button-m" aria-label="Remove visit"
            data-tip="Remove visit" :disabled="busy" @click="$emit('remove', items[index].key)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7" /></svg>
          </button>
        </div>
      </div>
    </template>
    <template #tile="{ index, position, size, ratio }">
      <template v-for="tile in [items[index].tiles[position]]" :key="tile.key">
        <div v-if="tile.post" v-post-peek="{ board: tile.item.board, id: tile.item.postId, post: tile.post, labelBoard: true }"
          class="frame" :style="{ '--lift': tileLift(size * Math.max(1, ratio), width) }">
          <Post class="picture" :data="tile.post" :crop="timelineSquare" :fidelity="Fidelity.Sample"
            :style="{ '--tile-transition-name': activePostTransition === tile.post.id && galleryHandoff?.tileKey === tile.key ? 'tanaka-post-image' : undefined }"
            :censor="{ ratings: shownBlurredRatings }" :to="tile.location" :navigate="(event: MouseEvent) => openPost(event, index, position)" />
        </div>
        <RouterLink v-else class="missing" :to="tile.location">#{{ tile.item.postId }}</RouterLink>
      </template>
    </template>
  </TimelineList>
</template>

<style scoped>
.visit-head { margin: 0; padding: 0; list-style: none; }
/* The row hangs into the margin by its padding, so its text keeps the line
   of the context column (design system: a quiet control beside text hangs). */
.visit-row { margin-block-start: calc(-1 * var(--space-2)); margin-inline-start: -0.75rem; padding-inline-end: 0.75rem; gap: var(--space-2); }
.visit-row > .list-main { padding-block: var(--space-2); padding-inline-end: 0; }
button.list-main { border: 0; background: none; font: inherit; text-align: start; }
.list-meta { display: flex; flex-wrap: wrap; column-gap: var(--space-2); overflow-wrap: anywhere; }
time { color: hsl(var(--neutral-light)); font-variant-numeric: tabular-nums; }
.list-title { white-space: normal; overflow-wrap: anywhere; }
.button svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.frame, .picture, .missing { width: 100%; height: 100%; border-radius: inherit; }
.frame { --lift-active: 0; }
.frame:has(:focus-visible) { --lift-active: var(--lift); }
@media (hover: hover) {
  .frame:hover { --lift-active: var(--lift); }
}
.picture {
  --tile-rise: calc(-4px * var(--lift-active));
  --tile-scale: calc(1 + .75 * var(--lift-active));
  --tile-shadow: 0 calc(1.4rem * var(--lift-active)) calc(2.2rem * var(--lift-active)) calc(-1rem * var(--lift-active)) hsl(226deg 40% 3% / 85%);
}
.missing { display: grid; place-items: center; background: hsl(var(--surface)); overflow-wrap: anywhere; }
</style>
