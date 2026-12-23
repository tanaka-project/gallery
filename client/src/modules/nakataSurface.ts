import type { Eyes, MaskData, Point } from './nakata.ts'

const limit = (x: number, max = 1) => Math.max(-max,Math.min(max,x))

// Weak perspective, in units of one projected eye spacing. For symmetric
// anchors the midpoint shifts by their relative depth times tan(yaw).
export function fitSurface({ eyes, points, peaks, reason }: MaskData, pitch: number) {
  if (!eyes || reason || points?.length !== 28 || peaks?.length !== 28) return
  const [[x,y],[u,v]] = eyes
  const dx = u-x, dy = v-y, d = dx*dx+dy*dy
  if (d < 1e-8) return
  const t = points.map(([a,b]) => ((a-x)*dx+(b-y)*dy)/d-.5)
  const cues: [number,number][] = []
  function add(value: number, weight: number, ...ids: number[]) {
    const confidence = Math.min(...ids.map(i => peaks![i]))
    if (confidence > .25) cues.push([limit(value,1.45),weight*Math.min(1,(confidence-.25)/.45)])
  }
  add(t[23]/.5, 1.4, 23)
  add(-(t[0]+t[4])/.8, 1.4, 0,4)
  add(-(t[1]+t[3])/.74, .6, 1,3)
  add(t[2]/.42, .3, 2)
  const span = (i: number) => Math.max(...t.slice(i,i+6))-Math.min(...t.slice(i,i+6))
  const l = span(11), r = span(17)
  if (Math.min(l,r) > .12) add((l-r)/(l+r)*2.5,.7,11,12,13,14,15,16,17,18,19,20,21,22)
  if (cues.length < 2) return
  // Robust least squares, limiting the influence of a misplaced landmark.
  let tangent = 0
  for (let i=0; i<5; i++) {
    let sum = 0, total = 0
    for (const [value,weight] of cues) {
      const w = weight/Math.max(1,Math.abs(value-tangent)/.32)
      sum += w*value
      total += w
    }
    tangent = sum/total
  }
  const yaw = Math.atan(tangent)*.86
  const turn = Math.abs(Math.sin(yaw))
  const temples = t[4]-t[0]
  const scale = Math.min(peaks[0],peaks[4]) > .35 ? 1+limit((temples/2-1)*.65,.18) : 1
  return { yaw, tilt: pitch*2, scale, turn }
}

type Fit = NonNullable<ReturnType<typeof fitSurface>>

// A raised nose bridge between two eye seats. Outside each seat the
// surface continues as a circular arc towards the temple. Stop at the
// silhouette (surface tangent parallel to the viewing direction).
export function surfaceProjection([[x,y],[u,v]]: Eyes, fit: Fit) {
  const { yaw, tilt, scale, turn } = fit
  const dx = (u-x)*24, dy = (v-y)*24
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const size = scale*(1+.32*turn*turn)
  const shift = limit(yaw*4)*(size*c-1)*.5
  return ([px,py]: Point): Point => {
    const t = (px-12)/9, h = (py-12.25)/9
    const a = Math.abs(t), side = Math.sign(t)
    let X = t, Z = .18*(1-4*t*t)
    if (a > .5) {
      const start = .24, radius = 1.05
      const angle = Math.min(start+(a-.5)/radius,Math.PI/2-side*yaw)
      X = side*(.5+radius*(Math.sin(angle)-Math.sin(start)))
      Z = radius*(Math.cos(angle)-Math.cos(start))
    }
    // Fade into the original artwork near frontal so neutral faces
    // retain the familiar pointed corners.
    const blend = Math.min(1,turn*4)
    const horizontal = shift+size*((X*blend+t*(1-blend))*c+Z*s)
    const taper = 1-.34*turn*Math.max(0,side*Math.sign(yaw))* Math.min(1,a)
    const vertical = Math.min(1.13,size)*(taper*h*Math.cos(tilt)+Z*Math.sin(tilt))
    return [(x+u)*12+horizontal*dx-vertical*dy,(y+v)*12+horizontal*dy+vertical*dx]
  }
}

export function surfaceGrid(project: (p: Point) => Point) {
  const lines: string[] = []
  function line(at: (i: number) => Point) {
    lines.push('M'+Array.from({length:41},(_,i) => project(at(i/40)).map(n => n.toFixed(3)).join(',')).join('L'))
  }
  for (let x=2; x<=22; x++) line(t => [x,7+10*t])
  for (let y=7; y<=17; y++) line(t => [2+20*t,y])
  return lines.join('')
}
