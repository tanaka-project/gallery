export function shufflePool(icon: SVGSVGElement) {
  icon.getAnimations({ subtree: true }).forEach(animation => animation.cancel())
  const duration = 700
  const pose = (transform: string, offset: number) => ({ transform, offset, easing: 'ease-in-out' })
  const front = pose('none', 0)
  const back = pose('translate(-5.4px, 2.2px) rotate(-31deg) scale(.97)', 0)
  const above = pose('translate(2px, -7px) rotate(-5deg)', .5)
  const below = pose('translate(-7px, 9px) rotate(-21deg)', .5)
  // Exchange layers while separated. Both pictures have the same tint here.
  const top = [front, above, below, { ...front, offset: 1 }]
  const bottom = [back, below, above, { ...back, offset: 1 }]
  icon.querySelectorAll('.pool-front').forEach(el => el.animate(top, duration))
  icon.querySelector('.pool-back')?.animate(bottom, duration)
  const tint = (amount: number) => [
    { fillOpacity: amount, offset: .24 },
    { fillOpacity: .2, offset: .5 },
    { fillOpacity: amount, offset: .76 }
  ]
  icon.querySelector('use[fill-opacity="0"]')?.animate(tint(0), duration)
  icon.querySelector('.pool-back')?.animate(tint(.4), duration)
}
