<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import { PreviewSize } from '@/types/common'
// @TODO: export properly from the zen-bridge package
import { type Post } from 'zen-bridge/build/module/lib/types/interfaces/data'

const props = withDefaults(
  defineProps<{
    posts: Post[]
    crop?: boolean
    minColumnWidth?: number
    gap?: number
  }>(),
  {
    minColumnWidth: PreviewSize.Large,
    gap: 12
  }
)

const container = ref<HTMLElement>()
const { width } = useElementSize(container)

const columnCount = computed(() =>
  Math.max(1, Math.floor(width.value / props.minColumnWidth))
)

const gutterCount = computed(() => Math.max(0, columnCount.value - 1))

const pxgap = computed(() => props.gap + 'px')
const pxgw = computed(() => props.gap * gutterCount.value + 'px')

// function that splits the array into n arrays where
// element 0 is the first array, element 1 is the second array, etc.
function unzip<T>(array: T[], n: number) {
  if (n == 0 || array.length == 0) return []
  if (n == 1) return [array]
  const result: T[][] = []
  for (let i = 0; i < n; i++) {
    result.push([])
  }
  for (let i = 0; i < array.length; i++) {
    result[i % n].push(array[i])
  }
  return result
}

const highestColumnConfig = computed(() => {
  if (props.posts.length == 0) return { itemCount: 0, heightCoefficient: 0 }
  if (props.crop) {
    const count = Math.ceil(props.posts.length / columnCount.value)
    return {
      itemCount: count,
      heightCoefficient: count
    }
  } else {
    const heights = props.posts.map(
      (post) => post.dimensions.height / post.dimensions.width
    )
    const columns = unzip(heights, columnCount.value)
    const colHeights = columns.map((column) =>
      column.reduce((a, b) => a + b, 0)
    )
    const highestIndex = colHeights.indexOf(Math.max(...colHeights))
    return {
      itemCount: columns[highestIndex].length,
      heightCoefficient: colHeights[highestIndex]
    }
  }
})

const height = computed(
  () =>
    `${
      highestColumnConfig.value.heightCoefficient *
        (width.value / columnCount.value) +
      props.gap * highestColumnConfig.value.itemCount
    }px`
)

function getOrderingStyle() {
  const cols = columnCount.value
  let style = ''
  for (let i = 1; i <= cols; i++) {
    if (i == cols) {
      style += `.plist-item:nth-of-type(${cols}n) { order: ${i}; }`
    } else {
      style += `.plist-item:nth-of-type(${cols}n+${i}) { order: ${i}; }\n`
    }
  }
  return style
}

onMounted(() => {
  const orderingStyleEl = document.createElement('style')
  orderingStyleEl.dataset.plist = 'ordering'
  document.head.appendChild(orderingStyleEl)
  orderingStyleEl.textContent = getOrderingStyle()
})

onUnmounted(() => {
  const orderingStyleEl = document.querySelector(
    '[data-plist="ordering"]'
  ) as HTMLElement
  if (orderingStyleEl) {
    document.head.removeChild(orderingStyleEl)
  }
})

watch(columnCount, () => {
  const orderingStyleEl = document.querySelector(
    '[data-plist="ordering"]'
  ) as HTMLElement
  if (orderingStyleEl) {
    orderingStyleEl.textContent = getOrderingStyle()
  }
})
</script>

<template>
  <div
    ref="container"
    class="plist-container"
    :style="{ '--cols': columnCount, height }"
  >
    <Post
      v-for="post in posts"
      :key="post.md5"
      :data="post"
      :crop="crop"
      revealed
      fidelity="sample"
      class="plist-item"
    />
    <span
      v-for="i in gutterCount"
      :key="i"
      class="plist-item plist-gutter"
    />
  </div>
</template>

<style scoped>
.plist-container {
  display: flex;
  flex-flow: column wrap;
  align-content: space-between;
  transition: height 200ms;
}

.plist-item {
  width: calc((100% - v-bind(pxgw))/ var(--cols));
  margin-block-end: v-bind(pxgap);
}

.plist-gutter {
  flex-basis: 100%;
  width: v-bind(pxgap);
  margin: 0;
}
</style>