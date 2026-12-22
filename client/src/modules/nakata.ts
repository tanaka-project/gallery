import { shallowRef } from 'vue'

export type Point = [number, number]
export type Eyes = [Point, Point]
export type Mode = 'Image' | 'Points' | 'Flat' | 'Perspective' | 'Phantom' | 'Tailored'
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

const mirror = ([x,y]: Point): Point => [24-x,y]
const wing = contour([12,9.3],
  [[8.9,6.6],[5.3,8.4],[1.3,5.25]],
  [[2.9,8.6],[1.5,12.2],[4.4,15.5]],
  [[6.5,17.9],[9.1,17.2],[10.5,16.1]],
  [[11.3,16.5],[12,17.8]])
const windowShape = contour([3.95,10.6],
  [[6.5,9.05],[9.95,9.55],[10.85,12.85]],
  [[9.45,15.3],[5.1,15.85],[3.95,10.6]])

// Undo the perspective and roll before measuring the lids. Otherwise the
// nearer eye would be enlarged twice. Measure against the model's centres
// so dragging a correction moves the mask without changing its shape.
function localPoint([x,y]: Point, [[a,b],[c,d]]: Eyes, k: number): Point {
  const dx = (c-a)/2
  const dy = (d-b)/2
  const length2 = dx*dx + dy*dy
  const u = x-(a+c)/2
  const v = y-(b+d)/2
  const t = (u*dx+v*dy)/length2
  const h = (v*dx-u*dy)/length2
  return [12+4.5*(t-k)/(1-k*t), 12.25+4.5*h*(1-k*k)/(1-k*t)]
}

// Tailored starts 20% shorter. Larger eyes recover the full Phantom
// opening before the surrounding rim needs to grow.
const minimum = windowShape.map(([x,y]): Point => [x,12.25+(y-12.25)*.8])

function fitWing(result: Preview | undefined, index: number, k: number) {
  const first = 11 + 6*index
  const { points, peaks, eyes } = result ?? {}
  if (!eyes || !points || !peaks || points.length < first+6 || peaks.length < first+6 || result?.reason ||
      Math.min(...peaks.slice(first,first+6)) < .35) return { wing, hole: minimum }
  const lids = points.slice(first,first+6).map(point => {
    const local = localPoint(point,eyes,k)
    return index ? mirror(local) : local
  })
  const xs = lids.map(([x]) => x)
  const ys = lids.map(([,y]) => y)
  // Measure thickness across the lid so a tilted wink stays at baseline.
  const span = Math.max(...xs)-Math.min(...xs)
  const slope = span > 0 ? (ys[xs.indexOf(Math.max(...xs))]-ys[xs.indexOf(Math.min(...xs))])/span : 0
  const heights = lids.map(([x,y]) => y-slope*(x-7.5))
  if (span < 1 || Math.max(...heights)-Math.min(...heights) < 1.15) return { wing, hole: minimum }
  const extra = (value: number, limit: number) => Math.min(limit, Math.max(0,value))
  const top = extra(12.25-Math.min(...ys)-1.15, 1.7)-.5
  const bottom = extra(Math.max(...ys)-12.25-1.1, 1.65)-.5
  const outer = extra(7.5-Math.min(...xs)-2.5, .55)
  const inner = extra(Math.max(...xs)-7.5-2.5, .32)
  // Only expand each half of this convex aperture, leaving the bridge intact.
  const hole = windowShape.map(([x,y]): Point => [
    x+(x-7.5)*(x<7.5 ? outer : inner)/3.5,
    12.25+(y-12.25)*(1+(y<12.25 ? top : bottom)/2.5)
  ])
  const edge = wing.map(([x,y]): Point => {
    const weight = Math.max(0,1-Math.abs(x-7.5)/4.5)
    return [x-outer*Math.min(1,(12-x)/6), y+weight*(y<12.25 ? -Math.max(0,top) : Math.max(0,bottom))]
  })
  return { wing: edge, hole }
}

export function phantomContours(result?: Preview, k = 0) {
  if (!result) return { rim: [...wing, ...wing.map(mirror).reverse()], left: windowShape, right: windowShape.map(mirror) }
  const l = fitWing(result,0,k)
  const r = fitWing(result,1,k)
  return {
    rim: [...l.wing, ...r.wing.map(mirror).reverse()],
    left: l.hole, right: r.hole.map(mirror)
  }
}

export function maskPaths(eyes: Eyes, k: number, width: number, mode: Mode = 'Flat', result?: Preview) {
  const shape = mode === 'Tailored' ? phantomContours(result,k)
    : mode === 'Phantom' ? phantomContours() : { rim, left, right }
  const project = projection(eyes,k)
  const path = (points: Point[]) => 'M' + points.map(p => project(p).map(n => n.toFixed(3)).join(',')).join('L') + 'Z'
  const outline = path(shape.rim)
  const scale = Math.hypot(eyes[1][0]-eyes[0][0], eyes[1][1]-eyes[0][1])*24/9
  // Keep the pale rim at least one CSS pixel wide on the small previews.
  const stroke = Math.max(.85*scale, 24/Math.max(1,width))
  return { outline, fill: outline + path(shape.left) + path(shape.right), star: path(star), stroke }
}
