<script setup lang="ts">
import { useRoute } from 'vue-router'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const uiState = useUiStore()
defineProps<{ inputTarget?: string }>()
</script>

<template>
  <PoolSearch v-if="route.name === 'pools'" :input-target="inputTarget" @search="uiState.close" />
  <!-- On the phone the panel fills the sheet, which opens to show all of it. -->
  <SearchPanel v-else :mobile="Boolean(inputTarget)" :input-target="inputTarget" :data-fit-sheet="inputTarget ? '' : undefined" @search="uiState.close" />
</template>
