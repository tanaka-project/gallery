import { morphPath } from '@/modules/morphPath'

// A local copy lets us bend the original paths without animating other sprite users.
export function mountKey(el: unknown) {
  if (!(el instanceof SVGGElement) || el.childElementCount) return
  const key = document.getElementById('icon-preferences-account')
  key?.querySelectorAll('path').forEach(path => el.append(path.cloneNode()))
}

export function animateKey(icon: SVGSVGElement, { float = true } = {}) {
  const flying = icon.querySelector('.flying-key')
  if (!flying) return
  const duration = 1800
  const lift = (y: number, offset: number) => ({
    transform: `translateY(${y}px)`, offset, easing: 'ease-in-out'
  })
  const clock = flying.animate(
    float
      ? [lift(0, 0), lift(-1, .14), lift(-3.6, .32), lift(-2.6, .46), lift(-4.3, .64), lift(0, 1)]
      : [{ transform: 'none' }, { transform: 'none' }],
    duration
  )
  // Both outlines and translucent fills use absolute coordinate pairs in
  // the wings. Leave the centre untouched and bend more towards the tips.
  icon.querySelectorAll('.flying-key > path:not([stroke]):not(.key-light)').forEach(path => {
    morphPath(path, clock, drawing => {
      const beat = (height: number, offset: number) => {
        const bent = drawing.replace(/([\d.]+) ([\d.]+)/g, (pair, x, y) => {
          const reach = Math.max(0, Math.abs(Number(x) - 12) - 6) / 4.65
          return reach ? `${x} ${Number(y) + height * reach}` : pair
        })
        return { d: bent, offset }
      }
      return [
        beat(0, 0), beat(-2.6, .12), beat(3, .25), beat(-2.6, .44),
        beat(3, .57), beat(-.7, .79), beat(0, 1)
      ]
    }, true)
  })
  icon.querySelector('.key-light')?.animate({ opacity: [0, 1, 0] }, { delay: 960, duration: 620 })
}
