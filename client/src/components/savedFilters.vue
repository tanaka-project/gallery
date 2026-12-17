<script setup lang="ts">
import { computed, ref } from 'vue'
import { boardLabel } from '@/modules/boards'
import { displayTag, ratingOptions, tagName } from '@/modules/searchQuery'
import { tagCategoryKey } from '@/modules/tagCategories'
import type { FavoriteFacets, FavoriteSearch } from '@/modules/favoriteSearch'
import clearIcon from '@/assets/search/clear.svg'

// Under the Favorites or album title: the tags the search names, the boards
// the posts come from, and the tags most common among the posts shown.
// A suggested tag joins the search; a tag in the search turns to "not" on the
// first tap and leaves on the second.
const props = withDefaults(defineProps<{
  search: FavoriteSearch
  facets?: FavoriteFacets
  boards: { board: string; count: number }[]
  /** What the counts count. */
  noun?: 'favorite' | 'post'
}>(), { noun: 'favorite' })
const emit = defineEmits<{ change: [search: FavoriteSearch] }>()

// Characters and series first: they are what people look for in their own
// favorites. A few of each show until the list is opened.
const order = ['character', 'copyright', 'artist', 'general'] as const
const shortList = 5
const expanded = ref(false)
const longer = computed(() => order.some((category) => (props.facets?.[category].length ?? 0) > shortList))
const suggested = computed(() => order.flatMap((category) =>
  (props.facets?.[category] ?? []).slice(0, expanded.value ? undefined : shortList).map((facet) => ({ ...facet, category }))))

const ratingLabel = computed(() => props.search.ratings &&
  ratingOptions.filter((option) => props.search.ratings?.includes(option.value)).map((option) => option.label).join(', '))

function change(next: Partial<FavoriteSearch>) {
  emit('change', { ...props.search, ...next })
}

function addTag(tag: string) {
  change({ tags: [...props.search.tags, tag] })
}

function cycleTag(term: string) {
  change({ tags: term.startsWith('-')
    ? props.search.tags.filter((value) => value !== term)
    : props.search.tags.map((value) => value === term ? '-' + term : value) })
}

function toggleBoard(board: string) {
  const chosen = props.search.boards.includes(board)
  change({ boards: chosen ? props.search.boards.filter((value) => value !== board) : [...props.search.boards, board] })
}

function categoryOf(term: string) {
  const key = tagCategoryKey(tagName(term))
  return key ? `tag-${key}` : undefined
}
</script>

<template>
  <div class="favorite-filters">
    <div v-if="search.tags.length || ratingLabel" class="filter-row" aria-label="Search">
      <button
        v-for="term in search.tags"
        :key="term"
        type="button"
        class="chip filter-term"
        :class="categoryOf(term)"
        :aria-label="term.startsWith('-') ? `Remove not ${displayTag(term)}` : `Exclude ${displayTag(term)}`"
        :data-tip="term.startsWith('-') ? 'Remove' : 'Exclude'"
        @click="cycleTag(term)"
      >
        <span><span v-if="term.startsWith('-')" class="excluded">not </span>{{ displayTag(term) }}</span>
      </button>
      <button v-if="ratingLabel" type="button" class="chip filter-term" :aria-label="`Show every rating, not only ${ratingLabel}`" data-tip="Every rating" @click="change({ ratings: undefined })">
        {{ ratingLabel }} <img :src="clearIcon" alt="">
      </button>
      <button v-if="search.tags.length + (ratingLabel ? 1 : 0) > 1" type="button" class="button button-quiet button-s" @click="change({ tags: [], ratings: undefined })">
        Clear all
      </button>
    </div>
    <div v-if="boards.length > 1 || search.boards.length" class="filter-row" role="group" aria-label="Boards">
      <label v-for="item in boards" :key="item.board" class="chip chip-check">
        <input type="checkbox" :checked="search.boards.includes(item.board)" @change="toggleBoard(item.board)">
        {{ boardLabel(item.board) }} <span class="count">{{ item.count }}</span>
      </label>
    </div>
    <div v-if="suggested.length" class="filter-row facets" role="group" aria-label="Common tags">
      <button
        v-for="facet in suggested"
        :key="facet.tag"
        type="button"
        class="chip"
        :class="`tag-${facet.category}`"
        :aria-label="`Add ${displayTag(facet.tag)}, ${facet.count} ${facet.count === 1 ? noun : noun + 's'}`"
        @click="addTag(facet.tag)"
      >
        {{ displayTag(facet.tag) }} <span class="count">{{ facet.count }}</span>
      </button>
      <button v-if="longer" type="button" class="button button-quiet button-s" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ expanded ? 'Fewer tags' : 'More tags' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.favorite-filters {
  display: grid;
  gap: var(--space-2);
  margin-block-end: var(--space-4);
}

.filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
}

/* On a phone the common tags run in one line that scrolls sideways, so the
   grid stays near the top. */
@media (max-width: 40rem) {
  .facets {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    margin-inline: -1.25rem;
    padding-inline: 1.25rem;
  }
}

.chip {
  min-height: var(--size-s);
  padding: 0.2rem 0.75rem;
  font-size: var(--type-control-s);
}

.chip-check {
  --chip-size: var(--size-s);
  --box: 0.85rem;
}

.chip img {
  width: 0.9rem;
  height: 0.9rem;
}

.count {
  color: hsl(var(--text-muted));
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.excluded {
  color: hsl(var(--text-muted));
  font-weight: 400;
}
</style>
