import { reduceMotion } from './interfaceSettings'
import { openPreview } from './paperPreview'

const unit = (value: number) => Math.max(0, Math.min(1, value))

// Exact solution of a critically damped spring, independent of frame rate.
// Keep velocity when the target changes, including when leaving mid-turn.
function spring(initial: number) {
  let value = initial
  let velocity = 0
  return {
    settled: true,
    reset() {
      value = initial
      velocity = 0
      this.settled = true
    },
    step(target: number, dt: number, speed: number) {
      const delta = value - target
      const decay = Math.exp(-speed * dt)
      const travel = (velocity + speed * delta) * dt
      value = target + (delta + travel) * decay
      velocity = (velocity - speed * travel) * decay
      this.settled = Math.abs(value - target) < .001 && Math.abs(velocity) < .015
      if (this.settled) {
        value = target
        velocity = 0
      }
      return value
    }
  }
}

// A stable seed keeps the three prints in the same places in both views.
export function printPose(key: string, index: number) {
  let hash = 2166136261
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  const mirror = hash & 1 ? 1 : -1
  hash = Math.imul(hash ^ index, 16777619)
  function random() {
    hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b)
    return (hash >>> 0) / 4294967296 - .5
  }
  const side = ([0, -1, 1][index] ?? 0) * mirror
  const x = side * 7 + random() * 6
  const y = (index ? 3 : -2) + random() * 6
  const angle = side * 14 + random() * (index ? 10 : 15)
  return `translate(${x}cqw, ${y}cqw) rotate(${angle}deg)`
}

export function previewMotion(root: HTMLElement, series: boolean) {
  const prints = Array.from(root.querySelectorAll<HTMLElement>('.print:not(.empty)'))
  // Measure once, before the first frame. Work in percentages of the
  // square preview so the arc stays the same size across grid densities.
  const poses = !series ? prints.map(print => {
    const m = new DOMMatrixReadOnly(getComputedStyle(print).transform)
    const unit = 100 / root.clientWidth
    return {
      original: print.style.transform,
      x: m.e * unit,
      y: m.f * unit,
      tilt: Math.atan2(m.b, m.a),
      halfWidth: (Math.abs(m.a) * print.offsetWidth + Math.abs(m.c) * print.offsetHeight) * unit / 2
    }
  }) : []
  const opening = spring(0)
  const vertical = spring(.5)
  let preview: ReturnType<typeof openPreview>
  let frame = 0
  let last = 0
  let u = .5
  let v = .5
  let angle = 0
  let pendingDirection = false
  let entry = 0
  let inside = false
  let amount = 0

  function stop() {
    cancelAnimationFrame(frame)
    frame = last = amount = 0
    inside = false
    opening.reset()
    vertical.reset()
    preview?.close()
    preview = undefined
    poses.forEach(({ original }, i) => { prints[i].style.transform = original })
    for (const print of prints) {
      for (const prop of ['visibility', 'z-index']) print.style.removeProperty(prop)
    }
  }

  function projection() {
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)
    return ((u - .5) * dx + (v - .5) * dy) / (Math.abs(dx) + Math.abs(dy)) + .5
  }

  function progress() {
    if (series) return amount > .9 && prints.length > 1 ? 1 + unit((u - .28) / .47) : 1
    // Finish both lifts while the pointer is still over the photographs.
    // Leave a short pause between them and hold the last pose to the edge.
    const position = projection()
    const distance = position < .38 ? .38 * unit((position - entry) / (.38 - entry)) : unit(position)
    if (prints.length === 2) return unit((distance - .06) / .48)
    return unit((distance - .04) / .27) + unit((distance - .38) / .28)
  }

  function tick(now: number) {
    frame = 0
    const dt = last ? Math.min(.06, (now - last) / 1000) : 1 / 60
    const target = inside ? progress() : 0
    // Bound the spring's pull even if a single event spans the whole stack.
    const goal = series ? target : amount + Math.max(-.55, Math.min(.55, target - amount))
    amount = opening.step(goal, dt, series ? 15 : 14)
    const y = vertical.step(series && inside ? 1 - v : .5, dt, 23)
    if (!inside && opening.settled) return stop()
    if (!series && !reduceMotion()) {
      if (prints.length < 2) return stop()
      const moving = Math.min(Math.floor(amount), prints.length - 2)
      const t = amount - moving
      const arc = Math.sin(Math.PI * t)
      const side = (Math.cos(angle) >= 0 ? 1 : -1) * (moving ? -1 : 1)
      // Only nudge the resting stack if a wide or offset card would
      // occupy the outer edge where the tilted print changes depth.
      const edge = Math.max(...poses.map(({ x, halfWidth }, i) =>
        i === moving ? 0 : side * x + halfWidth * (i < moving ? .78 : 1)))
      const clearance = Math.max(0, edge - 34) * arc
      prints.forEach((print, i) => {
        const { x, y, tilt } = poses[i]
        const lift = i === moving ? arc : 0
        const progress = unit(amount - i)
        const dx = i === moving ? x + (side * 43 - x) * lift : x - side * clearance
        const dy = y + (i ? 7 : -7) * progress
        // Y is perpendicular to the horizontal sweep. Apply perspective
        // outside the seeded rotation so the entire silhouette narrows.
        print.style.transform = `translate(${dx}cqw, ${dy}cqw) perspective(250cqw)
          rotateY(${-side * 82 * lift}deg) rotate(${tilt + side * .21 * lift}rad) scale(${1 - .22 * progress})`
        print.style.zIndex = String(i < Math.round(amount) ? i : 5 - i)
      })
    } else {
      if (!reduceMotion() && !preview) {
        preview = openPreview(root, prints)
        if (preview) prints.forEach(print => print.style.removeProperty('visibility'))
      }
      if (reduceMotion() || !preview) {
        if (!inside) return stop()
        preview?.close()
        preview = undefined
        const index = series ? Math.min(prints.length - 1, Math.floor(u * prints.length)) : Math.round(target)
        prints.forEach((print, i) => { print.style.visibility = i === index ? 'visible' : 'hidden' })
        return
      }
      if (!preview.paint(amount, y)) return stop()
    }
    if (!opening.settled || !vertical.settled) {
      last = now
      frame = requestAnimationFrame(tick)
    } else last = 0
  }

  return {
    move(event: PointerEvent) {
      const width = root.clientWidth
      if (!width || !prints.length || (!series && prints.length === 1)) return
      u = unit(event.offsetX / width)
      // Follow the free edge from right to left.
      if (series) u = 1 - u
      v = unit(event.offsetY / width)
      if (!inside && amount < .05) {
        angle = Math.atan2(.5 - v, .5 - u)
        entry = Math.min(.25, projection())
        pendingDirection = true
      }
      if (pendingDirection && event.type === 'pointermove') {
        const { movementX: dx, movementY: dy } = event
        // Entry events can report zero deltas. Fall back to the inward
        // normal if movement is missing or points out of the card.
        if (dx * (.5 - u) + dy * (.5 - v) > 0) angle = Math.atan2(dy, dx)
        entry = Math.min(.25, projection())
        pendingDirection = false
      }
      inside = true
      if (!frame) frame = requestAnimationFrame(tick)
    },
    leave() {
      inside = false
      if (!frame) frame = requestAnimationFrame(tick)
    },
    stop
  }
}
