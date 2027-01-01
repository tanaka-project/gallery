<route>
name: kitchen-icons
meta:
  title: Icons
  requiresAuth: false
</route>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { iconPaths } from 'virtual:icons'

type IconEntry = {
  group: string
  short: string
  name: string
}

const entries = computed<IconEntry[]>(() =>
  iconPaths
    .map((rel) => {
      const [group = 'other', ...rest] = rel.split('/')
      const short = rest.join('-')
      return { group, short, name: `${group}-${short}` }
    })
    .sort((a, b) => a.group.localeCompare(b.group) || a.short.localeCompare(b.short))
)

const groupOrder = ['ui', 'page', 'preferences', 'mode', 'rating', 'gallery']

const groups = computed(() => {
  const byGroup = new Map<string, IconEntry[]>()
  for (const entry of entries.value) {
    const list = byGroup.get(entry.group) ?? []
    list.push(entry)
    byGroup.set(entry.group, list)
  }
  return [...byGroup.entries()].sort(
    ([a], [b]) => (groupOrder.indexOf(a) === -1 ? 99 : groupOrder.indexOf(a))
      - (groupOrder.indexOf(b) === -1 ? 99 : groupOrder.indexOf(b))
  )
})

const filter = ref('')
const filteredGroups = computed(() => {
  const q = filter.value.trim().toLowerCase()
  if (!q) return groups.value
  return groups.value
    .map(([group, list]) => [group, list.filter((e) => e.name.includes(q))] as const)
    .filter(([, list]) => list.length > 0)
})

const showGuides = ref(false)
const sampleFav = ref(false)
</script>

<template>
  <article class="page kitchen-icons">
    <header class="page-header">
      <h1 class="page-title grad-type">Icons</h1>
      <p class="page-subtitle">
        Every sprite icon in <code>client/src/icons</code> (24×24, stroke 2, round caps and joins)
        alongside real control contexts.
      </p>
    </header>

    <section class="surface section">
      <h2 class="section-title">Control contexts</h2>

      <div class="context-block">
        <span class="field-label">Viewer action tiles (.tile-action, 1.5rem)</span>
        <div class="tile-grid sample-tiles" data-spotlight>
          <button type="button" class="tile-action">
            <Icon name="ui-share" />
            Share
          </button>
          <button type="button" class="tile-action">
            <Icon name="ui-album" />
            Add to Album
          </button>
          <button type="button" class="tile-action" :aria-pressed="sampleFav" @click="sampleFav = !sampleFav">
            <FavoriteStar :active="sampleFav" />
            Favorite
          </button>
          <button type="button" class="tile-action">
            <Icon name="ui-image" />
            Copy image
          </button>
          <button type="button" class="tile-action">
            <Icon name="ui-link" />
            Copy link
          </button>
          <button type="button" class="tile-action">
            <Icon name="mode-image-search" />
            Find similar
          </button>
          <button type="button" class="tile-action">
            <Icon name="ui-avatar" />
            Avatar
          </button>
        </div>
      </div>

      <div class="context-block">
        <span class="field-label">Buttons (l / m / s / xs — 1.25em)</span>
        <div class="row" data-spotlight>
          <button type="button" class="button"><Icon name="ui-download" /> Size L</button>
          <button type="button" class="button button-icon" aria-label="Search"><Icon name="ui-search" /></button>
          <button type="button" class="button button-m"><Icon name="ui-filter" /> Size M</button>
          <button type="button" class="button button-m button-icon" aria-label="Back"><Icon name="ui-arrow-left" /></button>
          <button type="button" class="button button-s"><Icon name="ui-plus" /> Size S</button>
          <button type="button" class="button button-s button-icon" aria-label="Close"><Icon name="ui-close" /></button>
          <button type="button" class="button button-xs button-icon" aria-label="Exclude"><Icon name="ui-minus" /></button>
        </div>
      </div>

      <div class="context-block">
        <span class="field-label">Menu rows &amp; tag tools</span>
        <div class="sample-menu" data-spotlight>
          <button type="button" class="list-row pop-menu-item"><Icon name="ui-external-link" /> Open in new tab</button>
          <button type="button" class="list-row pop-menu-item"><Icon name="ui-pencil" /> Edit search</button>
          <button type="button" class="list-row pop-menu-item"><Icon name="ui-link" /> Copy link</button>
          <button type="button" class="list-row pop-menu-item"><Icon name="mode-image-search" /> Find similar</button>
          <button type="button" class="list-row pop-menu-item danger"><Icon name="ui-trash" /> Remove</button>
        </div>
      </div>
    </section>

    <section class="surface section">
      <div class="toolbar">
        <input v-model="filter" type="search" class="field-inner" placeholder="Filter icons…" aria-label="Filter icons">
        <label class="check">
          <input v-model="showGuides" type="checkbox">
          <span>Show 24px box</span>
        </label>
      </div>

      <div v-for="[group, list] in filteredGroups" :key="group" class="group">
        <h2 class="group-title">{{ group }} <span class="count">{{ list.length }}</span></h2>
        <div class="icon-grid" :class="{ guides: showGuides }">
          <div v-for="entry in list" :key="entry.name" class="icon-card" :title="entry.name">
            <div class="icon-stage">
              <Icon :name="entry.name" class="preview-icon" />
            </div>
            <span class="icon-label">{{ entry.short }}</span>
          </div>
        </div>
      </div>
    </section>
  </article>
</template>

<style scoped>
.kitchen-icons {
  display: grid;
  gap: var(--space-4);
  max-width: 60rem;
}

.section {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-4);
}

.section-title {
  margin: 0;
  font-size: var(--type-heading);
  font-weight: 700;
}

.context-block {
  display: grid;
  gap: var(--space-2);
}

.sample-tiles {
  max-width: 24rem;
}

.row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.sample-menu {
  display: grid;
  gap: var(--space-1);
  max-width: 18rem;
  padding: var(--space-1);
  border-radius: var(--radius-m);
  background: var(--fill-track);
}

.sample-menu .pop-menu-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 0 var(--space-3);
  border: 0;
  text-align: left;
  font: inherit;
  font-size: var(--type-control-m);
  font-weight: 700;
  color: inherit;
}

.sample-menu .pop-menu-item .icon {
  width: 1.2em;
  height: 1.2em;
  color: hsl(var(--text-muted));
}

.sample-menu .pop-menu-item.danger {
  color: hsl(var(--danger));
}

.sample-menu .pop-menu-item.danger .icon {
  color: currentColor;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}

.toolbar .field-inner {
  flex: 1 1 14rem;
  max-width: 22rem;
}

.group {
  display: grid;
  gap: var(--space-2);
}

.group-title {
  margin: 0;
  font-size: var(--type-label);
  font-weight: 700;
  color: hsl(var(--text-muted));
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.count {
  font-weight: 600;
  opacity: 0.7;
}

.icon-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(6.2rem, 1fr));
  gap: var(--space-2);
}

.icon-card {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-2);
  border-radius: var(--radius-s);
  background: var(--fill-track);
}

.icon-stage {
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
}

.guides .icon-stage {
  outline: 1px dashed hsl(var(--primary-light) / 50%);
}

.preview-icon {
  width: 1.5rem;
  height: 1.5rem;
  flex: none;
}

.icon-label {
  font-size: var(--type-label);
  font-weight: 600;
  color: hsl(var(--text-muted));
  text-align: center;
  word-break: break-word;
}
</style>
