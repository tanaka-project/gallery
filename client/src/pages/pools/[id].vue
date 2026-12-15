<route>
meta:
  title: Pool
  requiresAuth: false
</route>

<script setup lang="ts">
import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { defaultBoard, ensureBoard, poolLink } from '@/modules/boards'

const route = useRoute()
const router = useRouter()
watch(() => route.fullPath, async (_, __, cleanup) => {
  if (!route.params.id) return
  let current = true
  cleanup(() => { current = false })
  const id = Number(route.params.id)
  const key = route.query.board ?? defaultBoard.value?.key
  const board = typeof key === 'string' ? await ensureBoard(key) : undefined
  if (current) await router.replace(board && !board.aggregate && Number.isSafeInteger(id) && id > 0
    ? poolLink(board.key, id)
    : '/pools')
}, { immediate: true })
</script>

<template>
  <p class="loading-state" role="status"><Loader /> Opening pool…</p>
</template>
