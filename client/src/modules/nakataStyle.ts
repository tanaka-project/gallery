import type { Eyes, Point } from './nakata.ts'

type Polygon = Point[]
type Mask = { outline: string; fill: string; stroke: number; star: string }
type Row = { eyes: Eyes; points: Point[]; yaw: number; mask: Mask }
export const palettes = {
  Midnight:['#141626','#fff9f2','#ffb571'],
  Phantom:['#fff1d9','#242036','#fc695c'],
  Rose:['#651935','#ffe2d9','#ffc660'],
  Amethyst:['#432568','#f0dcff','#ffb67e'],
  Lagoon:['#06404b','#b8ffdf','#ffca72'],
  Noir:['#101018','#ffcf75','#fff3dd']
}
export type Palette = keyof typeof palettes
const clamp = (x: number,lo=0,hi=1) => Math.min(hi,Math.max(lo,x))
const polygon = (path: string) => path.slice(1,-1).split('L').map(p=>p.split(',').map(Number) as Point)
const path = (points: Polygon) => 'M'+points.map(p=>p.map(x=>x.toFixed(3)).join(',')).join('L')+'Z'
const rgb = (hex: string) => hex.slice(1).match(/../g)!.map(x=>parseInt(x,16))
const luma = ([r,g,b]: number[]) => .213*r+.715*g+.072*b
function contrast(a: number[],b: number[]) {
  const light=luma(a)-luma(b)
  // Measure hue separation independently of brightness. Cap its contribution
  // so similar-value colours cannot win solely by being saturated.
  const chroma=Math.hypot(...a.map((v,i)=>v-b[i]-light))
  return Math.abs(light)+Math.min(42,.52*chroma)
}

// Use the avatar already decoded by the browser. The caller handles images
// unavailable to canvas (e.g. cross-origin) by retaining Midnight.
export function choosePalette(img: HTMLImageElement, outline: string): Palette {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=96
  const ctx=canvas.getContext('2d')
  if (!ctx) return 'Midnight'
  ctx.drawImage(img,0,0,96,96)
  const pixels=ctx.getImageData(0,0,96,96).data
  // Sample outside the rim by arc length, ignoring areas cropped by the circle.
  const contour=document.createElementNS('http://www.w3.org/2000/svg','path')
  contour.setAttribute('d',outline)
  const length=contour.getTotalLength(), samples: number[][]=[]
  for(let i=0;i<96;i++){
    const p=contour.getPointAtLength(length*i/96)
    const q=contour.getPointAtLength(length*(i+1)/96)
    const angle=Math.atan2(q.y-p.y,q.x-p.x)+Math.PI/2
    for(const gap of [.55,1.25]){
      const x=p.x+gap*Math.cos(angle), y=p.y+gap*Math.sin(angle)
      if(Math.hypot(x-12,y-12)>=11.98) continue
      const k=4*(Math.floor(y*4)*96+Math.floor(x*4))
      samples.push(Array.from(pixels.slice(k,k+3)))
    }
  }
  if (!samples.length) return 'Midnight'
  let best=-Infinity, name='Midnight'
  for(const [key,[fill,rim]] of Object.entries(palettes)){
    const a=rgb(fill), b=rgb(rim)
    const scores=samples.map(p=>.58*contrast(a,p)+.42*contrast(b,p)).sort((x,y)=>x-y)
    const score=.7*scores.reduce((s,n)=>s+n,0)/scores.length+.3*scores[Math.floor(scores.length*.2)]
    const priority=score+(key==='Midnight'?4:0)
    if(priority>best){ best=priority; name=key }
  }
  return name as Palette
}

// Resample by arc length so dense Bézier segments and sparse corners round
// equally. Midpoint joins give consecutive quadratics a shared tangent.
function shadowContour(points: Polygon,spacing: number) {
  const edges=points.map(([x,y],i)=>{
    const [u,v]=points[(i+1)%points.length]
    return Math.hypot(u-x,v-y)
  })
  const length=edges.reduce((sum,n)=>sum+n,0)
  if(!length) return ''
  const count=clamp(Math.round(length/spacing),16,96)
  let edge=0, start=0
  const knots=Array.from({length:count},(_,i): Point=>{
    const distance=i*length/count
    while(start+edges[edge]<=distance) start+=edges[edge++]
    const t=(distance-start)/edges[edge]
    const [x,y]=points[edge], [u,v]=points[(edge+1)%points.length]
    return [x+t*(u-x),y+t*(v-y)]
  })
  const pair=([x,y]: Point)=>x.toFixed(3)+','+y.toFixed(3)
  const mid=(a: Point,b: Point)=>pair([(a[0]+b[0])/2,(a[1]+b[1])/2])
  return 'M'+mid(knots[count-1],knots[0])+knots.map((p,i)=>
    'Q'+pair(p)+' '+mid(p,knots[(i+1)%count])).join('')+'Z'
}

export function styleMask(row: Row, {optical=true,shade='face',sparkle=true,small=false} = {}) {
  const {eyes:[[x,y],[u,v]],mask,yaw,points}=row
  const dx=(u-x)*24,dy=(v-y)*24,d=Math.hypot(dx,dy)
  const ex=dx/d,ey=dy/d,cx=12*(x+u),cy=12*(y+v)
  const local=([a,b]: Point): Point=>[((a-cx)*ex+(b-cy)*ey)/d,((b-cy)*ex-(a-cx)*ey)/d]
  const screen=([a,b]: number[]): Point=>[cx+dx*a-dy*b,cy+dy*a+dx*b]
  const face=points.map(([a,b])=>local([24*a,24*b]))
  const rim=polygon(mask.outline)
  const parts=mask.fill.slice(1).split('M').slice(1).map(s=>polygon('M'+s))
  const w=Math.max(mask.stroke,small ? 24/36 : 0)
  const weight=optical ? Math.max(mask.stroke,.69) : w
  const holes=parts.map((hole,i)=>hole.map(p=>{
    if(!optical) return p
    const [a,b]=local(p),centre=i ? .5 : -.5
    return screen([centre+(a-centre)*1.045,b*1.085])
  }))
  const fill=mask.outline+holes.map(path).join('')
  // Project the shadow onto a raised nasal ridge and two cheek planes.
  // The cast runs down the face, changing direction as it crosses the nose.
  const nose=.65*clamp(face[23][0],-.48,.48)+.35*Math.sin(yaw)*.5
  const chin=1+.45*clamp(face[2][1]-1,-.2,.45)
  function cast(p: Point,inner=false): Point {
    if(shade==='flat') return [p[0]+.025*d,p[1]+.125*d]
    const [a,b]=local(p)
    const ridge=nose*(.59+.41*Math.tanh((b-.06)*3))
    const gap=a-ridge
    const contact=Math.exp(-((gap/.24)**2))
    const cheek=1-Math.exp(-((gap/.45)**2))
    const fall=(.08+.105*cheek-.055*contact)*chin*(inner ? .38 : 1)
    return screen([a+fall*(.18-.38*Math.sin(yaw)+.16*Math.tanh(gap*6)),b+fall])
  }
  const contour=(ps: Polygon,step: number)=>shade==='face' ? shadowContour(ps,d*step) : path(ps)
  const shadow=contour(rim.map(p=>cast(p)),.155)+holes.map(h=>contour(h.map(p=>cast(p,true)),.07)).join('')
  // Let the jaw samples pull a curved boundary towards them instead of
  // passing through every estimate. A bad cheek must not notch the cast.
  const jaw=face.slice(0,5).map(([a,b],i)=>[a,b,i]).filter(([a,b,i])=>
    i===2 || (i<2?a<-.2:a>.2) && b<.95)
  const boundary=[[face[0][0],-1],...jaw,[face[4][0],-1]].map(screen)
  const clip=shade==='face' ? 'M'+boundary[0]+boundary.slice(1,-1).map(([x,y],i)=>{
    const [u,v]=boundary[i+2]
    return 'Q'+[x,y]+' '+[(x+u)/2,(y+v)/2]
  }).join('')+'L'+boundary.at(-1)+'Z' : path(boundary)
  const side=yaw>.19?-1:1
  const wing=side===1 ? rim.slice(rim.length/2).reverse() : rim
  const radius=clamp(.37*d,1.95,3.8)
  const edgePoints=holes.flat()
  const candidate=wing.slice(9,31).map(p=>{
    const [a,b]=local(p)
    const centre=screen([a,b-.055])
    const edge=12-Math.hypot(centre[0]-12,centre[1]-12)
    const clearance=Math.min(...edgePoints.map(([x,y])=>Math.hypot(x-centre[0],y-centre[1])))
    return {centre,cost:Math.abs(a-side*.7)+Math.max(0,radius-edge)+Math.max(0,radius*.86-clearance)}
  }).sort((a,b)=>a.cost-b.cost)[0]
  const [sx,sy]=candidate.centre
  const spark=sparkle
    ? 'M'+sx+','+(sy-radius)+[0,1,2,3].map(i=>{
      const point=(angle: number,r: number)=>[sx+radius*r*Math.sin(angle),sy-radius*r*Math.cos(angle)]
      const a=i*Math.PI/2
      return 'Q'+point(a+Math.PI/4,.14)+' '+point(a+Math.PI/2,1)
    }).join('')+'Z' : mask.star
  return {fill,shadow,clip,spark,weight,shade,side}
}
