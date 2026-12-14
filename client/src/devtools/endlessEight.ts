import { ignite } from '@/modules/ignite'

// Each new take overrides the previous one just before Classic's sparks would appear.
const takes = [490, 410, 340, 275, 225, 180, 145]

export function endlessEight(button: HTMLElement, icon: Element) {
  ignite(button, true)
  const finale = takes.reduce((sum, duration) => sum + duration, 0)
  for (const animation of icon.getAnimations({ subtree: true })) {
    if (animation instanceof CSSTransition) continue
    const effect = animation.effect
    if (!(effect instanceof KeyframeEffect) || !effect.target) continue
    const timing = effect.getTiming()
    if (!effect.target.matches('.star-spark')) {
      const frames = effect.getKeyframes()
      let delay = 0
      for (const take of takes) {
        effect.target.animate(frames, {
          delay, easing: timing.easing, duration: Number(timing.duration) * take / takes[0],
          iterations: takes[0] / Number(timing.duration)
        })
        delay += take
      }
    }
    effect.updateTiming({ delay: finale + (timing.delay ?? 0) })
  }
}
