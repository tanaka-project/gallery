import { place, type Placement } from './nakataReview.ts'
import { fitSurface, surfaceProjection, surfaceGrid, bridgeProjection, editProjection, type Reference } from './nakataSurface.ts'
import { shallowRef } from 'vue'

export type Point = [number, number]
export type Eyes = [Point, Point]
export type Mode = 'Image' | 'Points' | 'Flat' | 'Perspective' | 'Phantom' | 'Tailored' | 'Pose' | 'Wrap' | 'Surface' | 'Hybrid' | 'Lids'
export interface MaskData {
  image?: string
  model: string
  faces?: [number, number, number, number, number][]
  crop?: [number, number, number, number]
  points?: Point[]
  peaks?: number[]
  eyes?: Eyes
  reason?: string
}

export interface Preview extends MaskData {
  faces: [number, number, number, number, number][]
  ms: number
}

// Explicit handoff to Kitchen in the same tab, persist only by explicit annotation.
export const inspection = shallowRef<Preview>()

// In the local eye frame the cutout centres are at x = ±1. The projective
// map (x+k)/(1+kx) fixes both anchors. Its derivatives at them give a width
// ratio of ((1+k)/(1-k))². Damp noisy estimates and keep the pole off the SVG.
export function perspective(result: MaskData) {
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

// Measure across the lid so a tilted wink stays at baseline.
function lidSize(lids: Point[]) {
  const xs = lids.map(([x]) => x)
  const left = lids[xs.indexOf(Math.min(...xs))]
  const right = lids[xs.indexOf(Math.max(...xs))]
  const width = right[0]-left[0]
  const slope = width > 0 ? (right[1]-left[1])/width : 0
  const heights = lids.map(([x,y]) => y-slope*(x-left[0]))
  return { width, height: Math.max(...heights)-Math.min(...heights) }
}

// Dimensionless perspective coefficients in a roll-corrected eye frame.
// Limit each cue before blending so a stylised nose cannot dominate.
export function headPose({ points, peaks, eyes, reason }: MaskData) {
  const flat = { yaw: 0, pitch: 0 }
  if (!eyes || reason || !points || !peaks || points.length < 28 || peaks.length < 28) return flat
  const [[x,y],[u,v]] = eyes
  const dx = u-x, dy = v-y
  const d = dx*dx+dy*dy
  if (d < 1e-8) return flat
  const p = points.map(([a,b]) => ({
    x: ((a-x)*dx+(b-y)*dy)/d-.5,
    y: ((b-y)*dx-(a-x)*dy)/d
  }))
  const reliable = (...ids: number[]) => ids.every(i => peaks[i] >= .35)
  const clamp = (n: number) => Math.max(-1,Math.min(1,n))
  const yaw: number[] = [], pitch: number[] = []
  if (reliable(0,4)) {
    yaw.push(clamp(-(p[0].x+p[4].x)*2))
    pitch.push(clamp((-(p[0].y+p[4].y)/2-.025)*6))
  }
  if (reliable(1,3)) yaw.push(clamp(-(p[1].x+p[3].x)*2))
  if (reliable(23)) yaw.push(clamp(p[23].x*5))
  if (reliable(2) && p[2].y > .45) {
    const chin = p[2]
    // Relative heights reduce sensitivity to different face proportions.
    if (reliable(23)) pitch.push(clamp((p[23].y/chin.y-.31)*7))
    if (reliable(24,25,26,27)) {
      const mouth = p.slice(24,28).reduce((s,q) => s+q.y/4,0)
      pitch.push(clamp((mouth/chin.y-.66)*7))
    }
    if (reliable(5,6,7,8,9,10)) {
      const brow = p.slice(5,11).reduce((s,q) => s-q.y/6,0)
      pitch.push(clamp((brow/chin.y-.54)*3))
    }
  }
  const browWidth = (i: number) => {
    const xs = p.slice(i,i+3).map(q => q.x)
    return Math.max(...xs)-Math.min(...xs)
  }
  if (reliable(5,6,7,8,9,10)) yaw.push(clamp((browWidth(5)-browWidth(8))*5))
  const openWidth = (i: number) => {
    const { width, height } = lidSize(p.slice(i,i+6).map(q => [q.x,q.y]))
    return width > .15 && height > .14 && height > .35*width &&
      reliable(i,i+1,i+2,i+3,i+4,i+5) ? width : 0
  }
  const leftWidth = openWidth(11), rightWidth = openWidth(17)
  if (leftWidth && rightWidth) yaw.push(clamp((leftWidth-rightWidth)*5))
  // Require corroboration and fade small disagreements around neutral.
  function blend(cues: number[], limit: number) {
    if (cues.length < 2) return 0
    const mean = cues.reduce((s,n) => s+n,0)/cues.length
    return limit*Math.sign(mean)*Math.max(0,Math.abs(mean)-.1)/.9
  }
  return { yaw: blend(yaw,.12), pitch: blend(pitch,.09) }
}

// Project the silhouette before stroking it. CSS perspective would also
// foreshorten the rim and rasterize the entire icon at thumbnail resolution.
export function projection([[x,y],[u,v]]: Eyes, k: number, pitch = 0) {
  const dx = (u-x)*12
  const dy = (v-y)*12
  return ([px,py]: Point): Point => {
    const t = (px-12)/4.5
    const h = (py-12.25)/4.5
    const w = 1 + k*t + pitch*h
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
export const star = contour([17.8,3.1], [[18.2,6.5],[21.3,7]], [[18.2,7.5],[17.8,10.9]],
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
function localPoint([x,y]: Point, [[a,b],[c,d]]: Eyes, k: number, pitch = 0): Point {
  const dx = (c-a)/2
  const dy = (d-b)/2
  const length2 = dx*dx + dy*dy
  const u = x-(a+c)/2
  const v = y-(b+d)/2
  const t = (u*dx+v*dy)/length2
  const h = (v*dx-u*dy)/length2
  const depth = 1-k*t-pitch*h
  if (depth < .25) return [NaN,NaN]
  return [12+4.5*(t-k+k*pitch*h)/depth, 12.25+4.5*h*(1-k*k)/depth]
}

// Tailored starts 20% shorter. Larger eyes recover the full Phantom
// opening before the surrounding rim needs to grow.
const minimum = windowShape.map(([x,y]): Point => [x,12.25+(y-12.25)*.8])

function fitWing(result: MaskData | undefined, index: number, k: number, pitch: number) {
  const first = 11 + 6*index
  const { points, peaks, eyes } = result ?? {}
  if (!eyes || !points || !peaks || points.length < first+6 || peaks.length < first+6 || result?.reason ||
      Math.min(...peaks.slice(first,first+6)) < .35) return { wing, hole: minimum }
  const lids = points.slice(first,first+6).map(point => {
    const local = localPoint(point,eyes,k,pitch)
    return index ? mirror(local) : local
  })
  if (lids.some(([x,y]) => !Number.isFinite(x+y))) return { wing, hole: minimum }
  const xs = lids.map(([x]) => x)
  const ys = lids.map(([,y]) => y)
  const { width, height } = lidSize(lids)
  if (width < 1 || height < 1.15) return { wing, hole: minimum }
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

export function phantomContours(result?: MaskData, k = 0, pitch = 0) {
  if (!result) return { rim: [...wing, ...wing.map(mirror).reverse()], left: windowShape, right: windowShape.map(mirror) }
  const l = fitWing(result,0,k,pitch)
  const r = fitWing(result,1,k,pitch)
  return {
    rim: [...l.wing, ...r.wing.map(mirror).reverse()],
    left: l.hole, right: r.hole.map(mirror)
  }
}

// Kitchen experiment. Use the far temple as a soft silhouette limit.
// Distances here are in eye spacings, positive towards the far side.
export function faceWrap(result: MaskData, yaw: number) {
  const { points, peaks, eyes, reason } = result
  const side = Math.sign(yaw)
  const temple = side > 0 ? 4 : 0
  if (!side || reason || !eyes || !points || !peaks ||
      ![2,23,temple].every(i => points[i] && peaks[i] >= .35)) return 0
  const [[x,y],[u,v]] = eyes
  const dx = u-x, dy = v-y, d = dx*dx+dy*dy
  if (d < 1e-8) return 0
  const offset = (i: number) => side*((points[i][0]-x)*dx+(points[i][1]-y)*dy)/d-side*.5
  const chinHeight = ((points[2][1]-y)*dx-(points[2][0]-x)*dy)/d
  if (chinHeight < .45) return 0
  const ramp = (n: number) => Math.min(1,Math.max(0,n))
  const turn = ramp((Math.abs(yaw)-.025)/.06)
  const midline = ramp((offset(23)*.7+offset(2)*.3-.04)/.16)
  const clearance = ramp((1.15-offset(temple))/.55)
  return turn*midline*clearance
}

// Bend progressively away from the bridge. The horizontal derivative
// stays positive, even past the far eye. Keep the vertical lid clearance.
export function wrapPoint([x,y]: Point, bend: number): Point {
  const distance = (x-12)*Math.sign(bend)/4.5
  if (distance <= -1 || !bend) return [x,y]
  const strength = Math.abs(bend)
  const curved = distance/(1+.42*strength*Math.max(0,distance))
  // Stretch from the near eye to the nose, then taper the displacement
  // towards the far temple so the outer edge stays tucked in.
  const weight = distance < 0 ? 1+distance : Math.max(0,1-curved/1.5)
  return [12+4.5*Math.sign(bend)*(curved+.32*strength*weight),y]
}

export function maskPaths(eyes: Eyes, k: number, width: number, mode: Mode = 'Flat', result?: MaskData, wire = false, target?: Reference, placement?: Placement) {
  const curved = mode === 'Hybrid' || mode === 'Surface'
  const fitted = mode === 'Pose' || mode === 'Wrap' || curved
  const pose = fitted && result ? headPose(result) : { yaw: k, pitch: 0 }
  const surface = curved && result ? fitSurface(result,pose.pitch) : undefined
  if (surface && placement?.yaw) {
    surface.yaw = Math.max(-.86,Math.min(.86,surface.yaw+placement.yaw*Math.PI/180))
    surface.turn = Math.abs(Math.sin(surface.yaw))
  }
  const amount = mode === 'Wrap' && result ? faceWrap(result,pose.yaw) : 0
  const yaw = pose.yaw*(1-amount)
  const shape = mode === 'Tailored' || fitted ? phantomContours(result,surface ? 0 : yaw,surface ? 0 : pose.pitch)
    : mode === 'Phantom' ? phantomContours() : { rim, left, right }
  const plane = projection(eyes,yaw,pose.pitch)
  const bend = Math.sign(pose.yaw)*amount
  const base = surface ? surfaceProjection(eyes,surface) : amount ? (p: Point) => plane(wrapPoint(p,bend)) : plane
  const hybrid = mode === 'Hybrid' && surface && result
    ? editProjection(bridgeProjection(result,surface,base,eyes),shape.rim,target) : undefined
  const local = hybrid?.project ?? base
  const pivot: Point = [(eyes[0][0]+eyes[1][0])/2,(eyes[0][1]+eyes[1][1])/2]
  const project = placement ? (p: Point): Point => {
    const [x,y] = local(p)
    const [a,b] = place([x/24,y/24],pivot,placement)
    return [a*24,b*24]
  } : local
  const path = (points: Point[]) => 'M' + points.map(p => project(p).map(n => n.toFixed(3)).join(',')).join('L') + 'Z'
  const outline = path(shape.rim)
  const scale = Math.hypot(eyes[1][0]-eyes[0][0], eyes[1][1]-eyes[0][1])*24/9
  // Keep the pale rim at least one CSS pixel wide on the small previews.
  const stroke = Math.max(.85*scale*((placement?.size ?? 100)/100), 24/Math.max(1,width))
  if (surface) {
    // Close the far aperture before it intersects the silhouette.
    const hole = (points: Point[], side: number) => {
      const open = Math.min(1,Math.max(0,(.92-side*surface.yaw)/.42))
      if (open < .23) return ''
      return path(points.map(([x,y]) => [12+side*4.5+(x-12-side*4.5)*open,y]))
    }
    return { outline, fill: outline + hole(shape.left,-1) + hole(shape.right,1),
      star: surface.yaw > .59 ? '' : path(star), stroke,
      anchors: hybrid?.anchors, grid: wire ? surfaceGrid(project) : undefined }
  }
  return { outline, fill: outline + path(shape.left) + path(shape.right), star: path(star), stroke }
}
