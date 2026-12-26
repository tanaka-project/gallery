import { ref } from 'vue'
import { useLocalStorage, useSessionStorage } from '@vueuse/core'
import type { Router } from 'vue-router'
import { announce, inField } from '@/modules/shortcuts'

// Dev mode adds the developer pages and tools to the command palette and a
// Kitchen link to the profile popout and the phone's Home sheet. The Konami
// code turns it on or off: ↑ ↑ ↓ ↓ ← → ← → B A on a keyboard, or the eight
// arrows as swipes on a touch screen. It is kept per browser, in every build.
// Without it the kitchen pages are not found (router.ts).

export const devMode = useLocalStorage('tanaka-dev-mode', false)

export function setDevMode(on: boolean) {
  devMode.value = on
  announce(on ? 'Dev mode on. The kitchen is open!' : 'Dev mode off.')
}

/** Whether a path is in the kitchen, which the router has only in dev mode. */
export function isKitchenPath(path: string) {
  return /^\/kitchen(\/|$)/.test(path)
}

/** The kitchen pages, read from the router so a new one lists itself. */
export function devPages(router: Router) {
  return router.getRoutes()
    .filter((route) => /^\/kitchen\/[^/:]+$/.test(route.path))
    .map((route) => ({ path: route.path, title: route.meta.title || route.path }))
    .sort((a, b) => a.title.localeCompare(b.title))
}

type Step = 'up' | 'down' | 'left' | 'right' | 'b' | 'a'
const code: Step[] = ['up', 'up', 'down', 'down', 'left', 'right', 'left', 'right', 'b', 'a']
const arrowSteps = 8
// A pause this long starts the code over.
const patience = 2000

/** Follows the code one step at a time; returns how far it has got. */
function tracker(length: number, timeout = patience) {
  let done = 0
  let at = -Infinity
  return (step: Step | undefined, time: number) => {
    if (time - at > timeout) done = 0
    at = time
    if (step === code[done]) done++
    // A third ↑ still leaves the first two in place.
    else done = step === 'up' ? (done === 2 ? 2 : 1) : 0
    if (done < length) return done
    done = 0
    return length
  }
}

const arrowKeys: Record<string, Step> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }

let installed = false
export function installDevMode() {
  if (installed) return
  installed = true

  const typed = tracker(code.length)
  // Capture runs before the shortcut layer, so the closing B and A neither
  // reveal blurred ratings nor turn the page. The arrows still move focus.
  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || inField(event.target)) return
    const letter = event.key.toLowerCase()
    const step = arrowKeys[event.key] ?? (letter === 'b' || event.code === 'KeyB' ? 'b' : letter === 'a' || event.code === 'KeyA' ? 'a' : undefined)
    const done = typed(step, event.timeStamp)
    if (done <= arrowSteps) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (done === code.length) setDevMode(!devMode.value)
  }, { capture: true })

  // Touch events rather than pointer events: iOS cancels the pointer once it
  // scrolls, but touchend still says where the finger left the screen.
  const swiped = tracker(arrowSteps, 3000)
  let start: { x: number; y: number; t: number } | undefined
  window.addEventListener('touchstart', (event) => {
    const touch = event.touches.length === 1 ? event.touches[0] : undefined
    start = touch && { x: touch.clientX, y: touch.clientY, t: event.timeStamp }
  }, { capture: true, passive: true })
  window.addEventListener('touchcancel', () => {
    start = undefined
  }, { capture: true, passive: true })
  window.addEventListener('touchend', (event) => {
    const touch = event.changedTouches[0]
    if (!start || !touch || event.touches.length) return
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    const quick = event.timeStamp - start.t < 1000
    start = undefined
    const distance = Math.max(Math.abs(dx), Math.abs(dy))
    // Allow short thumb strokes with some lateral drift. Taps are skipped,
    // so a tap between swipes does not break the code.
    if (!quick || distance < 28 || Math.min(Math.abs(dx), Math.abs(dy)) > distance * .75) return
    const step: Step = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')
    if (swiped(step, event.timeStamp) === arrowSteps) setDevMode(!devMode.value)
  }, { capture: true, passive: true })
}

export const galleryChapters = useSessionStorage('tanaka-kitchen-chapters', false, { writeDefaults: false })
export const chapterColumns = ref(false)
