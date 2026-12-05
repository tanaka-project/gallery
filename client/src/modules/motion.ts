import anime from 'animejs'

// One motion for everything that pops out: a spring in, a quick ease out.
// Reduced motion keeps only the fade.

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function springEnter(el: Element, done: () => void) {
  anime.remove(el)
  if (reduced()) {
    anime({ targets: el, opacity: [0, 1], duration: 150, easing: 'linear', complete: done })
    return
  }
  anime({
    targets: el,
    opacity: { value: [0, 1], easing: 'easeOutExpo', duration: 400 },
    scale: { value: [0.5, 1], easing: 'spring(1, 100, 60, 20)' },
    complete: done
  })
}

export function springLeave(el: Element, done: () => void) {
  anime.remove(el)
  anime({
    targets: el,
    opacity: [1, 0],
    scale: reduced() ? 1 : [1, 0.5],
    easing: 'easeInQuad',
    duration: reduced() ? 120 : 200,
    complete: done
  })
}

export function stopMotion(el: Element) {
  anime.remove(el)
}
