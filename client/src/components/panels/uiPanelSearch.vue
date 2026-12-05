<script setup lang="ts">
import { useUiStore } from '@/stores/ui'

const uiState = useUiStore()
defineProps<{ inputTarget?: string }>()
</script>

<template>
  <TagSearch panel :input-target="inputTarget" @search="uiState.close" />
</template>
