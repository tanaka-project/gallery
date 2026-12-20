<script setup lang="ts">
import { onUnmounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import PostPeek from '@/components/postPeek.vue'
import { usePostPeek } from '@/modules/postPeek'
import { loosePeek } from '@/modules/postPeekLink'

// The one post details card for post links outside the grids (see
// modules/postPeekLink.ts). Grids keep their own card and timing.
const peek = usePostPeek()
loosePeek.value = peek
onUnmounted(() => { if (loosePeek.value === peek) loosePeek.value = undefined })

// Opening a link changes the route; the card does not stay over the new page.
const route = useRoute()
watch(() => route.fullPath, () => peek.dismiss())
</script>

<template>
  <PostPeek :target="peek.target.value" @dismiss="peek.dismiss()" />
</template>
