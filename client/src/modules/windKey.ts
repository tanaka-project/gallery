// The controls key turns about its own shaft, which runs diagonally through the midpoint
// between the two loops: a short wind-up, a half turn with a rest, then another half turn.
export const gripOrigin = '12.996px 11.076px'

export function windKey(grip: Element, duration = 1640, delay = 0) {
  const turn = (angle: number, offset: number, easing = 'ease-in-out') => ({
    transform: `rotate3d(1, -1, 0, ${angle}deg)`, offset, easing
  })
  return grip.animate([
    turn(0, 0), turn(-24, 0.13), turn(194, 0.41), turn(180, 0.49),
    turn(180, 0.54), turn(380, 0.84), turn(354, 0.93), turn(360, 1)
  ], { duration, delay })
}
