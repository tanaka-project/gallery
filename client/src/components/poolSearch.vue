<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import sortingIcon from '@/assets/search/sorting.svg'
import type { PoolFilters } from '@/modules/safebooru'
import { boards } from '@/modules/boards'
import { usePoolQuery } from '@/modules/pools'

defineProps<{ inputTarget?: string }>()
const emit = defineEmits<{ search: [] }>()
const router = useRouter()
const { board, filters } = usePoolQuery()
const key = ref('')
const draft = ref({ ...filters.value })
const typed = computed(() => boards.value.find(item => item.key === key.value)?.family === 'danbooru2')
const orders = computed<{ value: PoolFilters['order']; label: string }[]>(() => [
  { value: 'updated', label: 'Recently updated' },
  { value: 'created_at', label: 'Recently created' },
  { value: 'name', label: 'Name' },
  ...(typed.value ? [{ value: 'post_count' as const, label: 'Post count' }] : [])
])
watch([board, filters], ([source, current]) => {
  key.value = source?.key ?? ''
  draft.value = { ...current }
}, { immediate: true })
watch(typed, enabled => {
  if (enabled) return
  draft.value.category = ''
  if (draft.value.order === 'post_count') draft.value.order = 'updated'
})
function search() {
  const { name, category, order } = draft.value
  void router.push({ name: 'pools', query: {
    board: key.value, q: name.trim() || undefined, type: category || undefined, sort: order === 'updated' ? undefined : order
  } })
  emit('search')
}
</script>

<template>
  <form class="pool-search" role="search" data-fit-sheet @submit.prevent="search">
    <h1 class="search-title grad-type">Pools</h1>
    <BoardSelect v-model="key" :choices="boards" @manage="emit('search')" />
    <Teleport defer :to="inputTarget || 'body'" :disabled="!inputTarget">
      <div :class="inputTarget ? 'pool-dock on-light' : 'pool-field'">
        <input v-model="draft.name" type="search" aria-label="Pool name" placeholder="Pool name"
          enterkeyhint="search" @keydown.enter.prevent="search">
        <button v-if="inputTarget" type="button" class="button button-quiet button-icon" aria-label="Search pools" :disabled="!key" @click="search">
          <Icon name="mode-search" />
        </button>
      </div>
    </Teleport>
    <div v-if="typed" v-thumb class="segmented segmented-s" role="radiogroup" aria-label="Pool type">
      <button v-for="type in (['', 'series', 'collection'] as const)" :key="type" type="button"
        role="radio" :aria-checked="draft.category === type" @click="draft.category = type">
        {{ type === 'series' ? 'Series' : type === 'collection' ? 'Collection' : 'All' }}
      </button>
    </div>
    <div class="search-group">
      <h2 class="group-title"><img :src="sortingIcon" alt=""> Sort by</h2>
      <RadioList v-model="draft.order" size="s" :options="orders" label="Sort by" />
    </div>
    <button v-if="!inputTarget" class="button button-primary" :disabled="!key">Search</button>
  </form>
</template>

<style scoped>
.pool-search { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-4); }
.pool-field input { width: 100%; min-width: 0; }
.pool-search .search-group { padding-block-start: var(--space-3); border-block-start: 1px solid hsl(var(--line)); }
.pool-dock {
  display: flex;
  align-items: center;
  color: hsl(var(--compl-background));
  padding-inline: var(--space-4) var(--space-2);
}
.pool-dock input {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
}
.pool-dock input::placeholder { color: hsl(var(--compl-background) / 70%); }
.pool-dock .button { color: hsl(var(--accent)); }
</style>
