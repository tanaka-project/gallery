import { lightingEnabled } from '@/modules/interfaceSettings'
// The light on glass edges follows the mouse (the ring in base.css under
// "Glass rim"). Each visible glass element gets the pointer position relative
// to itself, the direction from its centre to the pointer, and a closeness
// factor. Reads all rects first, then writes, once per frame. Touch and pens
// have no resting pointer, so they keep the static top edge.

const GLASS = '.glass, .glass-rim'
// Beyond this distance the facing glint stays at its weakest
const FAR = 900
const MIN_K = 0.45

export function installGlassLight() {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return

  let x = 0
  let y = 0
  let seen = false
  let frame = 0

  const update = () => {
    frame = 0
    if (!seen) return
    const width = window.innerWidth
    const height = window.innerHeight
    const elements = Array.from(document.querySelectorAll<HTMLElement>(GLASS))
    const rects = elements.map((el) => el.getBoundingClientRect())
    elements.forEach((el, index) => {
      const rect = rects[index]
      if (rect.width === 0 || rect.bottom < 0 || rect.right < 0 || rect.top > height || rect.left > width) return
      const dx = x - (rect.left + rect.width / 2)
      const dy = y - (rect.top + rect.height / 2)
      // 0deg points up and turns clockwise, as in conic-gradient()
      const angle = (Math.atan2(dx, -dy) * 180) / Math.PI
      const k = Math.max(MIN_K, 1 - Math.hypot(dx, dy) / FAR)
      el.style.setProperty('--rim-x', `${Math.round(x - rect.left)}px`)
      el.style.setProperty('--rim-y', `${Math.round(y - rect.top)}px`)
      el.style.setProperty('--rim-a', `${Math.round(angle)}deg`)
      el.style.setProperty('--rim-k', k.toFixed(2))
    })
  }

  const schedule = () => {
    if (lightingEnabled() && !frame) frame = requestAnimationFrame(update)
  }

  document.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return
    x = event.clientX
    y = event.clientY
    seen = true
    schedule()
  }, { passive: true })

  // Glass moves under a still pointer when the page scrolls or a popout
  // opens; aim it again a frame after either settles.
  document.addEventListener('scroll', schedule, { passive: true, capture: true })
  window.addEventListener('resize', schedule, { passive: true })
  for (const type of ['click', 'keydown', 'transitionend', 'animationend']) {
    document.addEventListener(type, () => requestAnimationFrame(schedule), { passive: true })
  }
}
