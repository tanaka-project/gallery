import { reduceMotion, lightingEnabled } from '@/modules/interfaceSettings'

export function ignite(control: HTMLElement | null | undefined, state: boolean | 'menu') {
  const icon = control?.querySelector('svg.favorite-star')
  if (!icon) return
  icon.getAnimations({ subtree: true }).forEach(animation => {
    if (!(animation instanceof CSSTransition)) animation.cancel()
  })
  if (reduceMotion()) return

  const duration = state ? 650 : 340
  const angle = state ? 144 : -72
  const turn = [
    { transform: 'rotate(0deg) scale(1)' },
    { transform: `rotate(${angle * .65}deg) scale(${state ? 1.18 : .86})`, offset: .55 },
    { transform: `rotate(${angle}deg) scale(1)` }
  ]
  icon.querySelectorAll('.star-turn').forEach(el => el.animate(turn, { duration, easing: 'ease-in-out' }))
  const fill = icon.querySelector('.star-fill')
  if (state === 'menu') {
    fill?.animate([{ opacity: 0 }, { opacity: 1, offset: .45 }, { opacity: 1, offset: .7 }, { opacity: 0 }], 1000)
  } else {
    fill?.animate({ opacity: state ? [0, 1] : [1, 0] }, duration * .8)
  }
  if (!state || !lightingEnabled()) return
  icon.querySelectorAll('.star-spark').forEach((spark, i) => {
    const ray = (radius: number, scale: number) =>
      `rotate(${i * 60 + 15}deg) translateY(-${radius}px) scale(${scale})`
    spark.animate([
      { transform: ray(8, .2), opacity: 0 },
      { transform: ray(12, 1), opacity: 1, offset: .4 },
      { transform: ray(16, .3), opacity: 0 }
    ], { delay: 500, duration: 420, easing: 'ease-out' })
  })
}

// A pin settling into place when a search is pinned.
export function settle(button: HTMLElement | null | undefined) {
  if (!button) return
  button.classList.remove('is-settling')
  void button.offsetWidth
  button.classList.add('is-settling')
  window.setTimeout(() => button.classList.remove('is-settling'), 500)
}
