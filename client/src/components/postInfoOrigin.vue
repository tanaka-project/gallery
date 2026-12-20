<script setup lang="ts">
import { computed } from 'vue'
import { ageOf } from '@/modules/age'

const props = defineProps<{ postId: number; createdAt?: string; boardName: string; postUrl?: string }>()
const age = computed(() => ageOf(props.createdAt))
const createdLabel = computed(() => props.createdAt ? new Date(props.createdAt).toLocaleString() : undefined)
</script>

<template>
  <div class="post-origin">
    <a class="origin-board" data-shortcut="post-board" :href="postUrl" target="_blank" rel="noopener noreferrer" :data-tip="`Open on ${boardName}`">
      <Icon name="gallery-board" /><span class="origin-name">{{ boardName }}</span><span class="origin-id">#{{ postId }}</span>
    </a>
    <time v-if="age" class="origin-age" :datetime="createdAt" :data-tip="createdLabel">{{ age }}</time>
  </div>
</template>

<style scoped>
.post-origin {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
}
.origin-board {
  display: inline-flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
  color: inherit;
  font-weight: 700;
  text-decoration: none;
}
.origin-board .icon { align-self: center; width: 1.55rem; height: 1.55rem; flex: none; }
.origin-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; -webkit-user-select: text; user-select: text; }
.origin-id { flex: none; color: hsl(var(--text-muted) / 70%); font-size: var(--type-meta); font-weight: 700; -webkit-user-select: text; user-select: text; }
.origin-board:is(:hover, :focus-visible) .origin-name { text-decoration: underline; }
.origin-age { flex: none; color: hsl(var(--neutral-light)); font-size: var(--type-meta); font-weight: 600; }
</style>
