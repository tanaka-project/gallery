<script setup lang="ts">
import { ref, inject, onMounted, Ref } from 'vue'
import { IPillItem } from '@/types/common'

// This is wrong and should use InjectionKey Symbol but TS is an idiot or something
const items = inject('pill-items', ref([])) as Ref<IPillItem[]>
const self = ref<HTMLDivElement>()

onMounted(() => {
  if (self.value) {
    items.value.push({
      el: self as Ref<HTMLDivElement>
    })
  }
})
</script>

<template>
  <div
    ref="self"
    class="pill-item"
  >
    <slot />
  </div>
</template>

<style>
.pill-item {
  padding: 0.5em 1em;
}
</style>