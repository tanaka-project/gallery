<script setup lang="ts">
import { computed, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { activityPostLink, boardLabel, searchFiltersLabel, searchLabel, searchLink, type Visit } from '@/modules/activity'
import { albumItemKey } from '@/modules/albums'
import { activePostTransition, galleryHandoff, gallerySequence, plainClick, transitionPost } from '@/modules/galleryNavigation'
import { shownBlurredRatings } from '@/modules/preferences'
import type { Post as Picture } from '@/modules/safebooru'
import { narrowTimeline, timelineHeight, timelineLayout, timelineSquare } from '@/modules/timeline'
import { Fidelity } from '@/types/common'

const props = defineProps<{
  visits: Visit[]
  posts: Record<string, Picture>
  editing: boolean
  busy: boolean
  now: Date
}>()
defineEmits<{ remove: [visit: string] }>()
const route = useRoute()
const router = useRouter()
const sources: Record<string, string> = {
  posts: 'Posts', favorites: 'Favorites', album: 'Album', 'shared-album': 'Shared album',
  pool: 'Pool', recents: 'Recents', direct: 'Viewed posts'
}
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const items = computed(() => {
  const today = new Date(props.now)
  today.setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  return props.visits.map(v => {
    const at = new Date(v.at)
    const search = v.search
    const tiles = v.posts.map(item => ({
      item, post: props.posts[albumItemKey(item)], key: 'visit-post-' + item.id, location: activityPostLink(item)
    }))
    return {
      key: v.visit, tiles, time: clock.format(at),
      link: search && searchLink(search),
      filters: search && searchFiltersLabel(search),
      day: at >= today ? 'Today' : at >= yesterday ? 'Yesterday' : at.toLocaleDateString(undefined, { dateStyle: 'medium' }),
      title: search ? searchLabel(search) : sources[v.source] ?? 'Viewed posts',
      board: search ? boardLabel(search.board) : '',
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
      <div class="meta"><time :datetime="visits[index].at">{{ items[index].time }}</time> {{ items[index].board }}</div>
      <RouterLink v-if="items[index].link" :to="items[index].link!" class="query">
        <strong>{{ items[index].title }}</strong>
        <span v-if="items[index].filters" class="filters">{{ items[index].filters }}</span>
      </RouterLink>
      <strong v-else>{{ items[index].title }}</strong>
      <button v-if="editing" class="button button-danger button-quiet button-m" :disabled="busy" @click="$emit('remove', items[index].key)">Remove visit</button>
    </template>
    <template #tile="{ index, position }">
      <template v-for="tile in [items[index].tiles[position]]" :key="tile.key">
        <Post v-if="tile.post" class="picture" :data="tile.post" :crop="timelineSquare" :fidelity="Fidelity.Sample"
          :style="{ '--tile-transition-name': activePostTransition === tile.post.id && galleryHandoff?.tileKey === tile.key ? 'tanaka-post-image' : undefined }"
          :censor="{ ratings: shownBlurredRatings }" :to="tile.location" :navigate="(event: MouseEvent) => openPost(event, index, position)" />
        <RouterLink v-else class="missing" :to="tile.location">#{{ tile.item.postId }}</RouterLink>
      </template>
    </template>
  </TimelineList>
</template>

<style scoped>
.meta, .filters { font-size: var(--type-meta); color: hsl(var(--text-muted)); }
time { font-variant-numeric: tabular-nums; margin-right: var(--space-2); color: hsl(var(--link)); }
.filters, .query { display: block; }
.query { color: inherit; text-decoration: none; overflow-wrap: anywhere; }
.query:hover { color: hsl(var(--link)); }
.picture, .missing { width: 100%; height: 100%; border-radius: inherit; }
.missing { display: grid; place-items: center; background: hsl(var(--surface)); overflow-wrap: anywhere; }
</style>
