<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { useWindowSize } from '@vueuse/core'
import { galleryLink, poolLink } from '@/modules/boards'
import { tileLift, applyTileLiftShift } from '@/modules/galleryLayout'
import { vPostPeek, loosePeek } from '@/modules/postPeekLink'
import { activityPostLink, boardLabel, type Visit } from '@/modules/activity'
import { albumItemKey } from '@/modules/albums'
import { isFavorite } from '@/modules/accountMirror'
import { activePostTransition, galleryHandoff, gallerySequence, plainClick, transitionPost } from '@/modules/galleryNavigation'
import { shownBlurredRatings } from '@/modules/preferences'
import { announce } from '@/modules/shortcuts'
import type { Post as Picture } from '@/modules/safebooru'
import { historyView, narrowTimeline, timelineHeight, timelineLayout, timelineSquare, type ConsolidatedVisit } from '@/modules/timeline'
import { Fidelity } from '@/types/common'
import ContextMenu from '@/components/contextMenu.vue'

const props = defineProps<{
  visits: ConsolidatedVisit[]
  posts: Record<string, Picture>
  editing: boolean
  selected: Set<string>
  busy: boolean
  now: Date
}>()
const emit = defineEmits<{
  select: [visit: string]
  pin: [search: NonNullable<Visit['search']>]
  removeVisit: [visit: string]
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
const uid = useId()
const checkId = (index: number) => `${uid}-visit-${index}`
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const items = computed(() => {
  const today = new Date(props.now)
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  return props.visits.map(v => {
    const at = new Date(v.at)
    const since = new Date(v.since)
    const startTime = clock.format(since)
    const endTime = clock.format(at)
    const time = startTime === endTime ? endTime : `${startTime}–${endTime}`
    const tiles = v.posts.map(item => ({
      item, post: props.posts[albumItemKey(item)], key: 'visit-post-' + item.id, location: activityPostLink(item)
    }))
    return {
      key: v.visit, tiles, time,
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

const visitMenu = ref<InstanceType<typeof ContextMenu>>()
const menuVisit = ref<{ key: string; title: string; link?: RouteLocationRaw }>()
const menuVisitHref = computed(() => (menuVisit.value?.link ? router.resolve(menuVisit.value.link).href : ''))

function openVisitMenu(event: MouseEvent, index: number) {
  if (props.editing) return
  if (!visitMenu.value?.open(event)) return
  const item = items.value[index]
  menuVisit.value = {
    key: item.key,
    title: props.visits[index].source === 'recents' ? 'Recents' : item.title,
    link: item.link
  }
}

async function copyVisitLink() {
  if (!menuVisitHref.value) return
  try {
    await navigator.clipboard.writeText(new URL(menuVisitHref.value, location.origin).href)
    announce('Link copied')
  } catch {
    announce('Could not copy to clipboard.')
  }
}
</script>

<template>
  <TimelineList :items :beside="!narrowTimeline && timelineLayout === 'Side by side'" :height="timelineHeight" :square="timelineSquare">
    <template #context="{ index }">
      <!-- The visit's head is one row: its time and what was open light
           together and hang into the margin, so the text lines up with the
           rail's dot. Its actions (the search's menu, the checkbox while
           editing) sit across the rail on a wide screen and end the row on
           the phone. -->
      <ul v-if="visits[index].search" class="visit-head">
        <RecentSearch class="visit-row" timeline :check-id="checkId(index)" :search="visits[index].search!" :now="now.getTime()"
          :editing :busy :selected="false"
          @pin="$emit('pin', visits[index].search!)" @remove="$emit('removeVisit', items[index].key)">
          <template #lead><span class="list-meta"><time :datetime="visits[index].at">{{ items[index].time }}</time></span></template>
          <template #end>
            <input :id="checkId(index)" type="checkbox" :checked="selected.has(items[index].key)" :disabled="busy"
              @change="$emit('select', items[index].key)">
          </template>
        </RecentSearch>
      </ul>
      <div v-else class="visit-head">
        <div class="list-row visit-row" @contextmenu="openVisitMenu($event, index)">
          <label v-if="editing" class="list-main" :for="checkId(index)">
            <span class="list-meta"><time :datetime="visits[index].at">{{ items[index].time }}</time> {{ items[index].board }}</span>
            <span class="list-title">{{ visits[index].source === 'recents' ? 'Recents' : items[index].title }}</span>
          </label>
          <button v-else-if="visits[index].source === 'recents'" type="button" class="list-main" @click="historyView = 'Posts'">
            <span class="list-meta"><time :datetime="visits[index].at">{{ items[index].time }}</time> {{ items[index].board }}</span>
            <span class="list-title">Recents</span>
          </button>
          <component :is="items[index].link ? 'RouterLink' : 'span'" v-else class="list-main" :to="items[index].link">
            <span class="list-meta"><time :datetime="visits[index].at">{{ items[index].time }}</time> {{ items[index].board }}</span>
            <span class="list-title">{{ items[index].title }}</span>
          </component>
          <span v-if="editing" class="row-actions">
            <input :id="checkId(index)" type="checkbox" :checked="selected.has(items[index].key)" :disabled="busy"
              @change="$emit('select', items[index].key)">
          </span>
        </div>
      </div>
    </template>
    <template #tile="{ index, position, size, ratio, origin }">
      <template v-for="tile in [items[index].tiles[position]]" :key="tile.key">
        <!-- The gallery's lift (--tile-lift-*), which the peek card also
             reads to stand clear of the grown picture. -->
        <div v-if="tile.post" v-post-peek="{ board: tile.item.board, id: tile.item.postId, post: tile.post, labelBoard: true }"
          class="frame" :style="{ '--tile-lift-amount': tileLift(size * Math.max(1, ratio), width) }"
          @pointerenter="applyTileLiftShift($event.currentTarget as HTMLElement, ($event.currentTarget as HTMLElement).closest('.timeline-list'))"
          @focusin="applyTileLiftShift($event.currentTarget as HTMLElement, ($event.currentTarget as HTMLElement).closest('.timeline-list'))">
          <Post class="picture" :data="tile.post" :crop="timelineSquare" :fidelity="Fidelity.Sample"
            :favorite="Boolean(isFavorite(tile.item.board, tile.post.id))"
            :style="{ '--tile-transition-name': activePostTransition === tile.post.id && galleryHandoff?.tileKey === tile.key ? 'tanaka-post-image' : undefined }"
            :censor="{ ratings: shownBlurredRatings }" :to="tile.location" :navigate="(event: MouseEvent) => openPost(event, index, position)" />
        </div>
        <RouterLink v-else class="missing" :to="tile.location">#{{ tile.item.postId }}</RouterLink>
      </template>
    </template>
  </TimelineList>

  <ContextMenu ref="visitMenu" :label="menuVisit ? menuVisit.title : 'Visit actions'">
    <template v-if="menuVisit">
      <p class="pop-menu-label list-meta" aria-hidden="true">{{ menuVisit.title }}</p>
      <a
        v-if="menuVisitHref"
        :href="menuVisitHref"
        target="_blank"
        rel="noopener noreferrer"
        class="list-row pop-menu-item"
        role="menuitem"
      >
        <Icon name="ui-external-link" class="ctx-glyph" />
        Open in new tab
      </a>
      <button
        v-if="menuVisitHref"
        type="button"
        class="list-row pop-menu-item"
        role="menuitem"
        @click="copyVisitLink"
      >
        <Icon name="ui-link" class="ctx-glyph" />
        Copy link
      </button>
      <button
        type="button"
        class="list-row pop-menu-item danger"
        role="menuitem"
        :disabled="busy"
        @click="emit('removeVisit', menuVisit.key)"
      >
        <Icon name="ui-trash" class="ctx-glyph" />
        Remove visit
      </button>
    </template>
  </ContextMenu>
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
.visit-row :deep(.row-actions) {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: var(--size-m);
  min-height: var(--size-m);
}
/* Across the rail: the actions' middle on the line of the dot's middle, the
   rail's gutter (timelineList) wide enough for a size-m control. */
@media (min-width: 701px) {
  .visit-row :deep(.row-actions) {
    position: absolute;
    top: 0;
    inset-inline-start: calc(0.75rem - var(--rail) - var(--space-3) / 2 - var(--space-2) - var(--size-m));
  }
}
.frame, .picture, .missing { width: 100%; height: 100%; border-radius: inherit; }
.frame {
  --tile-frame: inset 0 0 0 1px hsl(0deg 0% 100% / 9%);
  --tile-lift: -4px;
  --tile-lift-scale: 1.75;
  --tile-lift-shadow: hsl(226deg 40% 3% / 85%);
}
.frame {
  position: relative;
  z-index: 0;
  transition: z-index var(--tile-lift-dur, var(--dur-glide)) steps(20, start);
}
.frame:has(:focus-visible) {
  z-index: 20;
  transition: z-index 0s;
  --tile-shift-x: var(--tile-lift-x, 0px);
  --tile-shift-y: var(--tile-lift-y, calc(var(--tile-lift, 0px) * var(--tile-lift-amount, 0)));
  --tile-scale: calc(1 + (var(--tile-lift-scale) - 1) * var(--tile-lift-amount, 0));
}
@media (hover: hover) {
  .frame:hover {
    z-index: 20;
    transition: z-index 0s;
    --tile-shift-x: var(--tile-lift-x, 0px);
    --tile-shift-y: var(--tile-lift-y, calc(var(--tile-lift, 0px) * var(--tile-lift-amount, 0)));
    --tile-scale: calc(1 + (var(--tile-lift-scale) - 1) * var(--tile-lift-amount, 0));
    --tile-shadow: 0 calc(1.4rem * var(--tile-lift-shadow-amount, var(--tile-lift-amount, 0))) calc(2.2rem * var(--tile-lift-shadow-amount, var(--tile-lift-amount, 0)))
      calc(-1rem * var(--tile-lift-shadow-amount, var(--tile-lift-amount, 0))) var(--tile-lift-shadow);
  }
}
.missing { display: grid; place-items: center; background: hsl(var(--surface)); overflow-wrap: anywhere; }
</style>
