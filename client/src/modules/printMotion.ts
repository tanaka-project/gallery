import { lightingEnabled, reduceMotion } from './interfaceSettings'
import { openBook } from './poolBook'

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

function fan(prints: HTMLElement[], amount: number, x: number, y: number, width: number) {
  const aim = prints.length === 1 ? 0 : prints.length === 2 ? x - 1 : (x - .5) * 2
  const side = Math.sign(aim)
  const travel = unit((Math.abs(aim) - .08) / .76) * unit((amount - .65) / .35)
  // At the halfway point the passing pair are at opposite ends of their
  // arcs and clear each other. Only then change their stacking order.
  const arc = Math.sin(travel * Math.PI)
  for (const [i, print] of prints.entries()) {
    const direction = i === 1 ? -1 : i === 2 ? 1 : 0
    const centre = i === 0
    const moving = direction === side && !centre
    const front = centre ? 1 - travel : moving ? travel : 0
    const origin = centre ? .03 : direction * .075
    const restAngle = centre ? 6 : direction * 13
    const target = centre ? -side * (.185 * travel + .105 * arc)
      : direction * (.18 * (1 - front) + (moving ? .195 * arc : 0))
    const dx = origin + (target - origin) * amount
    const dy = (centre ? -.015 : .035) * (1 - amount) + amount * (.055 - front * .135 + (y - .5) * front * .06)
    const rotation = restAngle * (1 - amount) + amount * (target * 39 + (x - .5) * 7 * front)
    const scale = 1 - amount * (.23 * (1 - front) + (centre || moving ? .235 * arc : 0))
    print.style.transform = `translate(${dx * width}px,${dy * width}px) rotate(${rotation}deg) scale(${scale})`
    print.style.zIndex = String(moving && travel > .5 ? 4 : 3 - i)
  }
}

export function previewMotion(root: HTMLElement, series: boolean) {
  const prints = Array.from(root.querySelectorAll<HTMLElement>('.print:not(.empty)'))
  const images = prints.map(print => print.querySelector('img')!)
  const opening = spring(0)
  const horizontal = spring(.5)
  const vertical = spring(.5)
  let book: ReturnType<typeof openBook>
  let frame = 0
  let last = 0
  let u = .5
  let v = .5
  let width = 0
  let inside = false
  let unfolded = false

  function stop() {
    cancelAnimationFrame(frame)
    frame = last = 0
    inside = unfolded = false
    opening.reset()
    horizontal.reset()
    vertical.reset()
    book?.close()
    book = undefined
    root.classList.remove('fanning')
    for (const print of prints) {
      print.style.removeProperty('transform')
      print.style.removeProperty('z-index')
      print.style.removeProperty('visibility')
    }
  }

  function tick(now: number) {
    frame = 0
    const dt = last ? Math.min(.06, (now - last) / 1000) : 1 / 60
    const target = series && unfolded && prints.length > 1 ? 1 + unit((u - .28) / .47) : 1
    const amount = opening.step(inside ? target : 0, dt, series ? 15 : 18)
    if (amount > .9) unfolded = true
    if (amount < .1) unfolded = false
    const x = horizontal.step(inside ? u : .5, dt, 23)
    const y = vertical.step(inside ? v : .5, dt, 23)
    if (!inside && opening.settled) return stop()
    if (series && !reduceMotion() && !book) {
      book = openBook(root, images)
      if (book) prints.forEach(print => print.style.removeProperty('visibility'))
    }
    if (reduceMotion() || (series && !book)) {
      if (!inside) return stop()
      book?.close()
      book = undefined
      const index = Math.min(prints.length - 1, Math.floor(u * prints.length))
      prints.forEach((print, i) => { print.style.visibility = i === index ? 'visible' : 'hidden' })
      return
    }
    if (book) {
      if (!book.paint(amount, y)) return stop()
    } else {
      root.classList.add('fanning')
      fan(prints, amount, x, y, width)
      if (lightingEnabled()) {
        root.style.setProperty('--shine-x', x * 100 + '%')
        root.style.setProperty('--shine-y', y * 100 + '%')
      }
    }
    if (!opening.settled || !horizontal.settled || !vertical.settled) {
      last = now
      frame = requestAnimationFrame(tick)
    } else last = 0
  }

  return {
    move(event: PointerEvent) {
      width = root.clientWidth
      if (!width) return
      u = unit(event.offsetX / width)
      v = unit(event.offsetY / width)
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
