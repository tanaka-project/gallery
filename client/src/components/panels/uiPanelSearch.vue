<script setup lang="ts">
import { useRoute } from 'vue-router'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const uiState = useUiStore()
defineProps<{ inputTarget?: string }>()
</script>

<template>
  <PoolSearch v-if="route.name === 'pools'" :input-target="inputTarget" @search="uiState.close" />
  <TagSearch v-else panel :input-target="inputTarget" @search="uiState.close" />
</template>
