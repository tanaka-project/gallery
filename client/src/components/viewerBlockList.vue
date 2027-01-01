<script setup lang="ts">
import { computed } from 'vue'
import { useReorder } from '@/modules/reorder'
import { infoBlocks, visibleInfoBlocks, type InfoBlockId } from '@/modules/postViewer'
import { announce } from '@/modules/shortcuts'

const props = defineProps<{ labels: Record<InfoBlockId, string>; selected?: string }>()
const emit = defineEmits<{ edit: [id: InfoBlockId] }>()
const blocks = visibleInfoBlocks
const hidden = computed(() => infoBlocks.value.filter(block => !block.visible))
const { list, drag, shift, handle, item } = useReorder(reorder)

function reorder(from: number, to: number) {
  if (from === to || !blocks.value[to]) return
  const order = [...blocks.value]
  const [moved] = order.splice(from, 1)
  order.splice(to, 0, moved)
  let index = 0
  infoBlocks.value = infoBlocks.value.map(block => block.visible ? order[index++] : block)
  announce(props.labels[moved.id] + ', ' + (to + 1) + ' of ' + order.length)
}

</script>

<template>
  <div class="column">
    <div ref="list" class="blocks" :class="{ dragging: drag }">
      <div v-for="({ id }, i) in blocks" :key="id" class="block" :data-block="id"
        :class="{ lifted: drag?.from === i, selected: selected === id }"
        :style="{ translate: '0 ' + (shift(i) || 0) + 'px' }"
        v-bind="blocks.length > 1 ? item(i) : {}">
        <div class="block-head">
          <button type="button" class="edit" :aria-label="'Edit ' + labels[id]" @click="emit('edit', id)">
            <span class="caption" :class="{ 'grad-type': !['actions', 'navigation'].includes(id) }">{{ id === 'relations' ? 'Related posts' : labels[id] }}</span>
            <span class="button button-s edit-pill" :class="{ 'button-primary': selected === id }" aria-hidden="true"><Icon name="ui-pencil" /> Edit</span>
          </button>
          <ReorderHandle v-if="blocks.length > 1" v-bind="handle(i)" size="s" :label="labels[id]" @step="reorder(i, i + $event)" />
        </div>
        <ViewerBlockSample :id="id" />
      </div>
    </div>
    <div v-if="hidden.length" class="restore">
      Hidden
      <button v-for="entry in hidden" :key="entry.id" class="button button-m"
        @click="infoBlocks = infoBlocks.map(b => b.id === entry.id ? { ...b, visible: true } : b)">
        + {{ labels[entry.id] }}
      </button>
    </div>
  </div>
</template>

<style scoped>
/* Sunken rail framing the reorderable info column apart from the stage. */
.column {
  min-width: 0;
  padding: var(--space-2);
  background: var(--fill-track);
  box-shadow: var(--sunk);
  border-radius: calc(var(--radius-s) + var(--space-2));
}
.blocks { display: grid; position: relative; gap: var(--space-2); }
.block {
  position: relative;
  border-radius: var(--radius-s);
  padding: var(--space-3) var(--space-4) var(--space-4);
  background: hsl(var(--surface));
  user-select: none;
}
.dragging .block:not(.lifted) { transition: translate var(--dur-glide) var(--ease-out-soft); }
.lifted { z-index: 2; box-shadow: var(--shadow-float); }
.block-head {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-bottom: var(--space-3);
}
.edit {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  background: none;
  border: 0;
  padding: 0;
  color: inherit;
  text-align: left;
  border-radius: inherit;
}
.edit::after { content: ""; position: absolute; inset: 0; z-index: 1; }
.caption {
  min-width: 0;
  font-size: var(--type-meta);
  font-weight: 700;
  color: hsl(var(--text-muted));
}
.caption.grad-type { font-size: var(--type-title); }
.edit-pill { flex: none; pointer-events: none; }
.block-head > .grip { position: relative; z-index: 2; }
.block:is(:hover, :focus-within, .lifted, .selected) { outline: 2px solid hsl(var(--primary-light)); }
.block:hover .edit-pill { --_layer: var(--layer-hover); }
.restore {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-2);
  padding: var(--space-1) var(--space-1) 0;
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
}
</style>
