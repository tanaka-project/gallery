<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { boards } from '@/modules/boards'
import { usePoolQuery } from '@/modules/pools'

defineProps<{ inputTarget?: string }>()
const emit = defineEmits<{ search: [] }>()
const router = useRouter()
const { board, filters } = usePoolQuery()
const key = ref('')
const draft = ref({ ...filters.value })
const typed = computed(() => boards.value.find(item => item.key === key.value)?.family === 'danbooru2')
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
  <form class="pool-search" @submit.prevent="search">
    <h2 class="section-title">Search pools</h2>
    <span class="trigger select">
      <select v-model="key" aria-label="Board">
        <option v-for="item in boards" :key="item.key" :value="item.key">{{ item.label }}</option>
      </select>
      <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </span>
    <Teleport v-if="inputTarget" defer :to="inputTarget">
      <div class="pool-dock on-light">
        <input v-model="draft.name" type="search" aria-label="Pool name" placeholder="Pool name"
          enterkeyhint="search" @keydown.enter.prevent="search">
        <button type="button" class="button button-quiet button-icon" aria-label="Search pools" :disabled="!key" @click="search">
          <Icon name="mode-search" />
        </button>
      </div>
    </Teleport>
    <template v-else>
      <input v-model="draft.name" type="search" aria-label="Pool name" placeholder="Pool name"
        enterkeyhint="search">
    </template>
    <div v-if="typed" v-thumb class="segmented segmented-s" role="radiogroup" aria-label="Pool type">
      <button v-for="type in (['', 'series', 'collection'] as const)" :key="type" type="button"
        role="radio" :aria-checked="draft.category === type" @click="draft.category = type">
        {{ type === 'series' ? 'Series' : type === 'collection' ? 'Collection' : 'All' }}
      </button>
    </div>
    <label class="field">Sort by
      <span class="trigger select">
        <select v-model="draft.order">
          <option value="updated">Recently updated</option>
          <option value="created_at">Recently created</option>
          <option value="name">Name</option>
          <option v-if="typed" value="post_count">Post count</option>
        </select>
        <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </span>
    </label>
    <button v-if="!inputTarget" class="button button-primary" :disabled="!key">Search</button>
  </form>
</template>

<style scoped>
.pool-search { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-4); }
.pool-search input { min-width: 0; }
.pool-search .section-title { margin: 0; }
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
