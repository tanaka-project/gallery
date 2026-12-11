import { reduceMotion, lightingEnabled } from '@/modules/interfaceSettings'
// The one celebratory moment: when a favorite turns on, eight small sparks
// and a ring leave the heart while it fills with the sunset gradient (the
// fill itself is CSS on .heart-fill). Reduced motion skips the sparks.

const colors = ['hsl(22 92% 72%)', 'hsl(6 84% 75%)', 'hsl(355 75% 66%)', 'hsl(40 95% 85%)', 'hsl(170 43% 72%)']

export function ignite(button: HTMLElement | null | undefined) {
  if (!button || !lightingEnabled() || reduceMotion()) return
  const icon = button.querySelector('svg, img') ?? button
  const outer = button.getBoundingClientRect()
  const inner = icon.getBoundingClientRect()
  const burst = document.createElement('span')
  burst.className = 'ignite-burst'
  burst.setAttribute('aria-hidden', 'true')
  burst.style.left = `${inner.left - outer.left + inner.width / 2}px`
  burst.style.top = `${inner.top - outer.top + inner.height / 2}px`
  const ring = document.createElement('span')
  ring.className = 'ignite-ring'
  burst.append(ring)
  for (let k = 0; k < 8; k++) {
    const spark = document.createElement('span')
    spark.className = 'ignite-spark'
    spark.style.setProperty('--a', `${k * 45 + (Math.random() * 16 - 8)}deg`)
    spark.style.setProperty('--d', `${(1.3 + Math.random() * 0.6).toFixed(2)}rem`)
    spark.style.setProperty('--c', colors[k % colors.length])
    burst.append(spark)
  }
  button.append(burst)
  window.setTimeout(() => burst.remove(), 800)
}

// A pin settling into place when a search is pinned.
export function settle(button: HTMLElement | null | undefined) {
  if (!button) return
  button.classList.remove('is-settling')
  void button.offsetWidth
  button.classList.add('is-settling')
  window.setTimeout(() => button.classList.remove('is-settling'), 500)
}
