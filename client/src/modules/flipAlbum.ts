export function flipAlbum(icon: SVGSVGElement) {
  icon.getAnimations({ subtree: true }).forEach(animation => animation.cancel())
  const duration = 1450
  // Project rotation about the spine. The free edge rises before it
  // appreciably foreshortens. The same projection masks the pages below.
  const swing = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16
    const angle = (1 - Math.cos(Math.PI * t)) * Math.PI / 12
    return `matrix(${Math.cos(angle)}, ${-.48 * Math.sin(angle)}, 0, 1, 0, 0)`
  })
  const motion = [
    ...swing.map((transform, i) => ({ transform, offset: .24 * i / 16 })),
    ...swing.reverse().map((transform, i) => ({ transform, offset: .74 + .26 * i / 16 }))
  ]
  icon.querySelectorAll('.cover').forEach(el => el.animate(motion, duration))
  // One uninterrupted slide, with a short fade at the edge of the icon.
  const slide = [
    { transform: 'translate(27px, 11.5px)', opacity: 0 },
    { opacity: 1, offset: .16 },
    { transform: 'translate(11px, 11.5px)', opacity: 1 }
  ]
  icon.querySelectorAll('.photo').forEach(el => el.animate(slide, {
    delay: duration * .2, duration: duration * .53, easing: 'ease-out'
  }))
}
