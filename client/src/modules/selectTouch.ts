// On iOS a select keeps focus after its picker closes, and the next tap on it
// only takes that focus away instead of opening the picker again. So on touch
// a select lets go of focus once a value is chosen, and a tap on a select that
// still holds focus (the picker was dismissed without a choice) releases it
// first, so the same tap opens the picker.
export function installSelectTouch() {
  let touch = false

  document.addEventListener('pointerdown', (event) => {
    touch = event.pointerType !== 'mouse'
    if (!touch || !(event.target instanceof HTMLSelectElement)) return
    if (document.activeElement === event.target) event.target.blur()
  }, { capture: true, passive: true })

  document.addEventListener('change', (event) => {
    if (touch && event.target instanceof HTMLSelectElement) event.target.blur()
  }, true)
}
