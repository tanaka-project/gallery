// WheelEvent has no device ID. Keep momentum with the gesture that started
// it, but let repeated, separated small notches identify a slow wheel.
export function createWheelDetector() {
  let last = -Infinity
  let panUntil = -Infinity
  let step = 0
  let mouse = false
  let continuous = false
  return (event: WheelEvent & { wheelDeltaY?: number }) => {
    const { deltaMode, deltaX, deltaY, timeStamp, wheelDeltaY } = event
    const gap = timeStamp - last
    const size = Math.abs(deltaY)
    const fresh = gap > 200 || gap < 0
    const repeated = gap >= 35 && gap <= 650 && size === step && size >= 4
    last = timeStamp
    step = size
    if (deltaX) panUntil = timeStamp + 2000
    if (timeStamp < panUntil || !size) {
      continuous = true
      mouse = false
      return false
    }
    const notch = !!wheelDeltaY && wheelDeltaY % 120 === 0
    if (deltaMode !== 0 || (notch && (fresh || mouse || (!continuous && gap >= 35)))) {
      continuous = false
      mouse = true
      return true
    }
    if (fresh) {
      // Accelerated macOS wheels can start with fractional pixels.
      const offset = Math.abs(size - Math.round(size))
      const accelerated = size >= 1 && offset > 0 && offset < 0.01
      mouse = size >= 16 || accelerated || (repeated && !continuous)
      continuous = false
    } else if (!mouse && !continuous) {
      if (repeated) mouse = true
      else continuous = true
    }
    return mouse
  }
}
