import { shallowRef } from 'vue'

export type Point = [number, number]
export type Eyes = [Point, Point]
export type Mode = 'Image' | 'Points' | 'Flat' | 'Perspective'
export interface Preview {
  image?: string
  model: string
  faces: [number, number, number, number, number][]
  crop?: [number, number, number, number]
  points?: Point[]
  peaks?: number[]
  eyes?: Eyes
  reason?: string
  ms: number
}

// Explicit handoff to Kitchen in the same tab, persist only by explicit annotation.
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

// Project the silhouette before stroking it. CSS perspective would also
// foreshorten the rim and rasterize the entire icon at thumbnail resolution.
export function projection([[x,y],[u,v]]: Eyes, k: number) {
  const dx = (u-x)*12
  const dy = (v-y)*12
  return ([px,py]: Point): Point => {
    const t = (px-12)/4.5
    const h = (py-12.25)/4.5
    const w = 1 + k*t
    return [
      (x+u)*12 + ((t+k)*dx - h*dy)/w,
      (y+v)*12 + ((t+k)*dy + h*dx)/w
    ]
  }
}

// Flatten each quadratic/cubic once in the original 24-unit artwork.
// A projective map of a Bézier curve is generally a rational curve.
function contour(start: Point, ...segments: [Point, Point, Point?][]) {
  const points = [start]
  for (const [b,c,d] of segments) {
    const a = points[points.length-1]
    const steps = d ? 32 : 16
    for (let i=1; i<=steps; i++) {
      const t = i/steps
      const s = 1-t
      const at = (j: number) => d
        ? s**3*a[j] + 3*s*s*t*b[j] + 3*s*t*t*c[j] + t**3*d[j]
        : s*s*a[j] + 2*s*t*b[j] + t*t*c[j]
      points.push([at(0), at(1)])
    }
  }
  return points
}

const rim = contour([1.5,6.6], [[7,7],[12,9.8]], [[17,7],[22.5,6.6]],
  [[21,14.4],[17.7,20],[12,15.4]], [[6.3,20],[3,14.4],[1.5,6.6]])
const left = contour([4.3,9.9], [[9.3,9.7],[10.7,14.6]], [[6.1,15.1],[4.3,9.9]])
const right = left.map(([x,y]): Point => [24-x,y])
const star = contour([17.8,3.1], [[18.2,6.5],[21.3,7]], [[18.2,7.5],[17.8,10.9]],
  [[17.4,7.5],[14.3,7]], [[17.4,6.5],[17.8,3.1]])

export function maskPaths(eyes: Eyes, k: number, width: number) {
  const project = projection(eyes,k)
  const path = (points: Point[]) => 'M' + points.map(p => project(p).map(n => n.toFixed(3)).join(',')).join('L') + 'Z'
  const outline = path(rim)
  const scale = Math.hypot(eyes[1][0]-eyes[0][0], eyes[1][1]-eyes[0][1])*24/9
  // Keep the pale rim at least one CSS pixel wide on the small previews.
  const stroke = Math.max(.85*scale, 24/Math.max(1,width))
  return { outline, fill: outline + path(left) + path(right), star: path(star), stroke }
}
