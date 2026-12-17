<script setup lang="ts">
import { computed } from 'vue'
import { useReorder } from '@/modules/reorder'
import { infoBlocks, visibleInfoBlocks, type InfoBlockId } from '@/modules/postViewer'
import { announce } from '@/modules/shortcuts'

const props = defineProps<{ labels: Record<InfoBlockId, string>; selected?: string }>()
const emit = defineEmits<{ edit: [id: InfoBlockId] }>()
const blocks = visibleInfoBlocks
const hidden = computed(() => infoBlocks.value.filter(block => !block.visible))
const { list, drag, shift, handle } = useReorder(reorder)

function reorder(from: number, to: number) {
  if (from === to || !blocks.value[to]) return
  const order = [...blocks.value]
  const [item] = order.splice(from, 1)
  order.splice(to, 0, item)
  let index = 0
  infoBlocks.value = infoBlocks.value.map(block => block.visible ? order[index++] : block)
  announce(props.labels[item.id] + ', ' + (to + 1) + ' of ' + order.length)
}

</script>

<template>
  <div class="column">
    <div ref="list" class="blocks" :class="{ dragging: drag }">
      <div v-for="({ id }, i) in blocks" :key="id" class="block" :data-block="id" :class="{ lifted: drag?.from === i, selected: selected === id }"
        :style="{ translate: '0 ' + (shift(i) || 0) + 'px' }">
        <button class="edit" :aria-label="'Edit ' + labels[id]" @click="emit('edit', id)">
          <span class="caption"><span :class="{ 'grad-type': !['actions', 'navigation'].includes(id) }">{{ id === 'relations' ? 'Related posts' : labels[id] }}</span> <Icon name="page-preferences" size="1rem" /></span>
        </button>
        <ViewerBlockSample :id="id" />
        <ReorderHandle v-if="blocks.length > 1" v-bind="handle(i)" :label="labels[id]" @step="reorder(i, i + $event)" />
      </div>
    </div>
    <div v-if="hidden.length" class="restore">
      Hidden
      <button v-for="item in hidden" :key="item.id" class="button button-m"
        @click="infoBlocks = infoBlocks.map(b => b.id === item.id ? { ...b, visible: true } : b)">
        + {{ labels[item.id] }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.column { min-width: 0; }
.blocks { display: grid; position: relative; gap: var(--space-2); }
.block { position: relative; border-radius: var(--radius-s); padding: var(--space-4); background: hsl(var(--surface) / 35%); }
.dragging .block:not(.lifted) { transition: translate var(--dur-glide) var(--ease-out-soft); }
.lifted { z-index: 2; box-shadow: var(--shadow-float); }
.edit {
  display: grid; background: none; border: 0; color: inherit; border-radius: inherit;
}
.edit { width: 100%; padding: 0; text-align: left; margin-bottom: var(--space-3); }
.edit::after { content: ""; position: absolute; inset: 0; z-index: 1; }
.caption { display: flex; align-items: center; gap: var(--space-2); font-size: var(--type-meta); font-weight: 700; color: hsl(var(--text-muted)); }
.caption .grad-type { font-size: var(--type-title); }
.block > .grip { z-index: 2; position: absolute; right: var(--space-1); top: var(--space-1); border-radius: calc(var(--radius-s) - var(--space-1)); }
.block:is(:hover,:focus-within,.lifted,.selected) { outline: 2px solid hsl(var(--primary-light)); }
.block:is(:hover,:focus-within,.lifted,.selected) .edit::after { content: ""; position: absolute; inset: 0; z-index: 1; }
.caption { color: hsl(var(--link)); }
.restore { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-2); font-size: var(--type-meta); }
</style>
