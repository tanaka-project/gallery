// SVG d as a CSS property isn't portable. Follow the companion animation's
// timeline and write the geometry directly, including on replay or cancel.
const originals = new WeakMap<Element, string>()

export function morphPath(path: Element, clock: Animation,
  frames: (original: string) => { d: string, offset: number }[], easeSegments = false) {
  const original = originals.get(path) ?? path.getAttribute('d') ?? ''
  originals.set(path, original)
  const number = /-?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi
  const keys = frames(original).map(({ d, offset }) => ({
    d, offset, coords: d.match(number)!.map(Number)
  }))

  function draw() {
    const progress = clock.effect?.getComputedTiming().progress
    if (progress == null || !path.isConnected || clock.playState === 'finished') {
      if (original) path.setAttribute('d', original)
      else path.removeAttribute('d')
      return
    }
    const i = keys.findIndex(key => key.offset > progress)
    if (i > 0) {
      const a = keys[i - 1], b = keys[i]
      const t = (progress - a.offset) / (b.offset - a.offset)
      const mix = easeSegments ? t * t * (3 - 2 * t) : t
      let j = 0
      path.setAttribute('d', a.d.replace(number, () => {
        const n = j++
        return String(a.coords[n] + (b.coords[n] - a.coords[n]) * mix)
      }))
    }
    requestAnimationFrame(draw)
  }
  requestAnimationFrame(draw)
}
