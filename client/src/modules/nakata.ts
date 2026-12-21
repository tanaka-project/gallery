import { shallowRef } from 'vue'

export type Point = [number, number]
export type Eyes = [Point, Point]
export type Mode = 'Image' | 'Points' | 'Flat' | 'Perspective'
export interface Preview {
  image: string
  model: string
  faces: [number, number, number, number, number][]
  crop?: [number, number, number, number]
  points?: Point[]
  peaks?: number[]
  eyes?: Eyes
  reason?: string
  ms: number
}

// Explicit handoff to Kitchen in the same tab, never written to storage.
export const inspection = shallowRef<Preview>()

// In the local eye frame the cutout centres are at x = ±1. The projective
// map (x+k)/(1+kx) fixes both anchors. Its derivatives at them give a width
// ratio of ((1+k)/(1-k))². Damp noisy estimates and keep the pole off the SVG.
export function perspective(result: Preview) {
  const { points, eyes, peaks } = result
  if (!points || !eyes || !peaks || result.reason) return 0
  const dx = eyes[1][0] - eyes[0][0]
  const dy = eyes[1][1] - eyes[0][1]
  function span(first: number) {
    const projections = points!.slice(first, first + 6).map(([x,y]) => x * dx + y * dy)
    return Math.max(...projections) - Math.min(...projections)
  }
  const left = span(11)
  const right = span(17)
  if (Math.min(left, right) < .15 * (dx*dx + dy*dy) || Math.min(...peaks.slice(11,23)) < .35) return 0
  const ratio = Math.sqrt(left / right)
  return Math.max(-.12, Math.min(.12, .8 * (ratio - 1) / (ratio + 1)))
}

export function placement(eyes: Eyes, k: number, width: number) {
  const [[x,y],[u,v]] = eyes
  const a = 24 * (u-x) / 9
  const b = 24 * (v-y) / 9
  const half = width * 4.5 / 24
  const matrix = [a,b,0,k/half, -b,a,0,0, 0,0,1,0, a*half*k,b*half*k,0,1]
  return `translate(${(u+x-1)*50}%, ${(v+y-1)*50}%) matrix3d(${matrix.join(',')}) translateY(-1.041667%)`
}
