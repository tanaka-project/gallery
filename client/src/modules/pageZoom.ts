// On touch screens the page itself never zooms: pinches, double taps and
// swipes belong to the app (the grid's column pinch, the post's own zoom, the
// long press and swipes). The viewport meta forbids zoom, which Android and
// most browsers honour; iOS Safari ignores it, in the browser and on the Home
// Screen alike, so its pinch is cancelled here. Double-tap zoom is off through
// `touch-action: manipulation` on the root. The app's own handlers still get
// every touch, pointer and gesture event: they listen for them directly, and
// cancelling the default only keeps the page at its scale.
//
// Desktop browsers keep their page zoom: ctrl+wheel and a trackpad pinch
// outside the app's zoomable areas still zoom the page there.
export function installNoPageZoom() {
  if (!navigator.maxTouchPoints) return
  document.addEventListener('gesturestart', (event) => event.preventDefault())
  document.addEventListener('touchmove', (event) => {
    if (event.touches.length > 1 && event.cancelable) event.preventDefault()
  }, { passive: false })
}
