import { type MaskData, type Point, headPose, maskPaths, phantomContours, star } from './nakata.ts'
import { fitSurface } from './nakataSurface.ts'

function inside([x,y]: Point, polygon: Point[]) {
  let hit = false
  for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const [a,b] = polygon[i], [u,v] = polygon[j]
    if ((b>y) !== (v>y) && x < a+(y-b)*(u-a)/(v-b)) hit = !hit
  }
  return hit
}

export function coverage(path: string,points: Point[]) {
  const polygon = path.slice(1,-1).split('L').map(p => p.split(',').map(Number) as Point)
  return points.map(([x,y]) => inside([x*24,y*24],polygon))
}

const clamp = (x: number,lo: number,hi: number) => Math.min(hi,Math.max(lo,x))

// Units are eye spacings. The same rigid shell is rotated about both eye
// seats. A weak-perspective camera fixes their projected separation.
export function shell(data: MaskData, mode: 'Rigid' | 'Flexible' | 'Lids', width: number) {
  const {eyes,points=[],peaks=[]} = data
  if (!eyes || data.reason || Math.hypot(eyes[1][0]-eyes[0][0],eyes[1][1]-eyes[0][1]) < 1e-4) return
  const pose = fitSurface(data,headPose(data).pitch)
  if (!pose) return maskPaths(eyes,0,width,'Pose',data)
  const [[x,y],[u,v]] = eyes
  const dx = u-x, dy = v-y, d = dx*dx+dy*dy
  const frame = points.map(([a,b]) => [((a-x)*dx+(b-y)*dy)/d-.5, ((b-y)*dx-(a-x)*dy)/d])
  const flexible = mode !== 'Rigid'
  const yaw = pose.yaw*.91, tilt = pose.tilt*.65, turn = Math.abs(Math.sin(yaw))
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const cp = Math.cos(tilt), sp = Math.sin(tilt)
  const [nose,height] = frame[23]
  const trust = clamp((peaks[23]-.25)*2,0,1)*clamp(height*5,0,1)
  const predictedTip = .34*s/c
  const targetTip = clamp(nose,-.48,.48)
  const reach = clamp((targetTip-predictedTip)*trust + .17*s*turn*(1-trust),-.17,.17)
  function project([px,py]: Point): Point {
    const t = (px-12)/9, h = (py-12.25)/9
    const a = Math.abs(t), side = Math.sign(t)
    const outer = Math.max(0,a-.5)
    const rise = clamp((h+.08)/.70,0,1)
    const bridge = Math.max(0,1-2*a)
    const z = (.10+.24*rise)*bridge-.38*outer-.21*outer*outer
    const depth = z*cp-h*sp
    let X = (t*c+depth*s)/c
    let Y = (h*cp+z*sp)/c
    if (flexible) {
      const temple = side < 0 ? 0 : 4
      const extent = Math.abs(frame[temple][0])
      const predicted = 1.18-side*.35*s/c
      const wing = outer/.68
      if (peaks[temple] > .35) X += side*wing*clamp(extent+.12-predicted,-.10,.14)
      X += reach*rise*bridge
      // The temple curls behind the face. Keep the pointed upper
      // corners while shortening the distance to the far cheek.
      const far = Math.max(0,side*s)
      Y *= 1-.34*far*Math.min(1,a*1.6)
      // Draw the lower rim back up around the cheek and nose.
      Y -= turn*rise*rise*(.16+.075*bridge)
      Y *= c*(1+.08*turn)
    }
    return [(x+u)*12+24*(dx*X-dy*Y),(y+v)*12+24*(dy*X+dx*Y)]
  }
  const shape = phantomContours()

  const path = (points: Point[]) => 'M'+points.map(p=>project(p).map(n=>n.toFixed(3)).join(',')).join('L')+'Z'
  function opening(lid: Point[],first: number) {
    if (mode !== 'Lids' || Math.min(...peaks.slice(first,first+6)) < .35) return path(lid)
    const centre = first === 11 ? 7.5 : 16.5
    // Bring lid samples back to the shell before tailoring the opening.
    const local = frame.slice(first,first+6).map(([a,b]) => {
      let px = centre, py = 12.25
      for (let i=0;i<6;i++) {
        const [X,Y] = project([px,py])
        const rx = X/24-(x+u)/2, ry = Y/24-(y+v)/2
        px += 9*(a-(dx*rx+dy*ry)/d)
        py += 9*(b-(dx*ry-dy*rx)/d)
      }
      return [px-centre,py-12.25]
    })
    const xs=local.map(p=>p[0]), ys=local.map(p=>p[1])
    const w=clamp((Math.max(...xs)-Math.min(...xs)+1.35)/6.0,.84,1.08)
    const h=clamp((Math.max(...ys)-Math.min(...ys)+1.45)/4.3,.79,1.17)
    const cx=clamp((Math.max(...xs)+Math.min(...xs))/2,-.25,.25)
    const cy=clamp((Math.max(...ys)+Math.min(...ys))/2,-.32,.32)
    const original = path(lid)
    const samples = points.slice(first,first+6)
    const visible = coverage(original,samples)
    for (const amount of [1,.6,.3]) {
      const candidate = path(lid.map(([a,b])=>[
        a+amount*(cx+(a-centre)*(w-1)), b+amount*(cy+(b-12.25)*(h-1))
      ]))
      if (coverage(candidate,samples).every((hit,i)=>hit || !visible[i])) return candidate
    }
    return original
  }
  const outline = path(shape.rim)
  const stroke = Math.max(.85*Math.sqrt(d)*24/9,24/width)
  return {yaw:pose.yaw,outline,fill:outline+opening(shape.left,11)+opening(shape.right,17),star:flexible && yaw>.55 ? '' : path(star),stroke}
}
