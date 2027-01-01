import { ref, onBeforeUnmount } from 'vue'
import { useEventListener } from '@vueuse/core'

const dragThreshold = 6

// Direct children of the positioned list are the sortable rows.
export function useReorder(reorder: (from: number, to: number) => void) {
  const list = ref<HTMLElement>()
  const drag = ref<{ pointer: number; from: number; to: number; offset: number; y: number; dy: number; gap: number; scroller: HTMLElement | null }>()
  let pending: { pointer: number; from: number; startX: number; startY: number; target: HTMLElement } | undefined
  let suppressClick = false
  let frame = 0

  function start(event: PointerEvent, from: number, captureTarget = event.currentTarget as HTMLElement, startY = event.clientY) {
    if (drag.value || !list.value || list.value.children.length < 2) return
    const row = list.value.children[from] as HTMLElement
    const scroller = list.value.closest<HTMLElement>('[data-order-scroll]')
    captureTarget.setPointerCapture(event.pointerId)
    drag.value = { scroller, pointer: event.pointerId, from, to: from, y: event.clientY,
      offset: startY - row.getBoundingClientRect().top, dy: 0,
      gap: row.offsetHeight + parseFloat(getComputedStyle(list.value).rowGap) }
    frame = requestAnimationFrame(update)
  }

  // Keep the DOM order stable during pointer capture. Translate the neighbours
  // across the gap and persist only the final drop, so cancelling costs no write.
  function update() {
    const d = drag.value
    const root = list.value
    if (!d || !root) return
    const top = root.getBoundingClientRect().top
    const rows = Array.from(root.children) as HTMLElement[]
    const row = rows[d.from]
    if (!row) return cancel()
    const y = d.y - top - d.offset
    d.dy = y - row.offsetTop
    d.to = rows.filter((other, i) => i !== d.from &&
      other.offsetTop + other.offsetHeight / 2 < y + (i > d.from ? row.offsetHeight : 0)).length
    const bounds = d.scroller?.getBoundingClientRect()
    const edge = Math.min(row.offsetHeight, 64)
    const speed = d.y < (bounds?.top ?? 0) + edge ? -9 : d.y > (bounds?.bottom ?? innerHeight) - edge ? 9 : 0
    if (speed && Math.abs(d.dy) > 4) (d.scroller ?? window).scrollBy(0, speed)
    frame = requestAnimationFrame(update)
  }

  function shift(index: number) {
    const d = drag.value
    if (!d) return
    if (index === d.from) return d.dy
    if (index > d.from && index <= d.to) return -d.gap
    if (index < d.from && index >= d.to) return d.gap
    return 0
  }

  function cancel() {
    pending = undefined
    cancelAnimationFrame(frame)
    drag.value = undefined
  }
  function drop(event: PointerEvent) {
    if (pending?.pointer === event.pointerId) pending = undefined
    const d = drag.value
    if (!d || event.pointerId !== d.pointer) return
    d.y = event.clientY
    cancelAnimationFrame(frame)
    update()
    cancel()
    if (suppressClick) setTimeout(() => { suppressClick = false }, 0)
    if (list.value?.children[d.from]) reorder(d.from, d.to)
  }

  useEventListener(window, 'pointermove', (event: PointerEvent) => {
    if (!pending || pending.pointer !== event.pointerId) return
    if (Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) < dragThreshold) return
    const { from, target, startY } = pending
    pending = undefined
    suppressClick = true
    start(event, from, target, startY)
  })
  useEventListener(window, 'pointerup', (event: PointerEvent) => {
    if (pending?.pointer === event.pointerId) pending = undefined
  })
  useEventListener(window, 'pointercancel', (event: PointerEvent) => {
    if (pending?.pointer === event.pointerId) pending = undefined
  })
  useEventListener(window, 'click', (event: MouseEvent) => {
    if (!suppressClick) return
    suppressClick = false
    event.preventDefault()
    event.stopPropagation()
  }, true)

  useEventListener(window, 'keydown', event => {
    if (drag.value && event.key === 'Escape') {
      event.preventDefault()
      event.stopImmediatePropagation()
      cancel()
    }
  }, true)
  useEventListener(window, 'blur', cancel)
  onBeforeUnmount(cancel)

  function handle(index: number) {
    return {
      onPointerdown: (event: PointerEvent) => {
        if (event.button === 0) start(event, index)
      },
      onPointermove: (event: PointerEvent) => {
        if (drag.value?.pointer === event.pointerId) drag.value.y = event.clientY
      },
      onPointerup: drop,
      onLostpointercapture: cancel,
      onPointercancel: cancel
    }
  }

  // Whole-item drag for mouse and pen: waits for a small movement threshold so
  // plain clicks still activate the item. Touch keeps scrolling and drags from the handle.
  function item(index: number) {
    return {
      onPointerdown: (event: PointerEvent) => {
        if (event.button !== 0 || event.pointerType === 'touch' || drag.value || !list.value || list.value.children.length < 2) return
        if ((event.target as Element | null)?.closest('.grip')) return
        suppressClick = false
        pending = {
          pointer: event.pointerId,
          from: index,
          startX: event.clientX,
          startY: event.clientY,
          target: event.currentTarget as HTMLElement
        }
      },
      onPointermove: (event: PointerEvent) => {
        if (drag.value?.pointer === event.pointerId) drag.value.y = event.clientY
      },
      onPointerup: drop,
      onLostpointercapture: cancel,
      onPointercancel: cancel
    }
  }

  return { list, drag, shift, handle, item }
}
