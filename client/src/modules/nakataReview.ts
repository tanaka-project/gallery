import type { Point, Preview } from './nakata.ts'
import { handles, type Reference } from './nakataSurface.ts'

export const issues = ['Detection','Placement','Shape','Looks good','Unsure'] as const
export type Issue = typeof issues[number]
export interface Placement { x: number; y: number; rotation: number; size: number; yaw: number }
export interface Review {
  issues: Issue[]
  placement: Placement
  anchors?: Reference
  points?: Point[]
}
export const neutral = { x:0, y:0, rotation:0, size:100, yaw:0 }
export const emptyReview = (): Review => ({ issues:[], placement:neutral })

export function toggleIssue(current: Issue[], issue: Issue): Issue[] {
  if (current.includes(issue)) return current.filter(i => i !== issue)
  if (issue === 'Looks good' || issue === 'Unsure') return [issue]
  return [...current.filter(i => i !== 'Looks good' && i !== 'Unsure'),issue]
}

export function readReview(raw: Partial<Review>): Review | undefined {
  const pair = (p: Point) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
  if (raw.anchors && !handles.every(key => pair(raw.anchors![key]))) return
  if (raw.points && (!Array.isArray(raw.points) || raw.points.length !== 28 || !raw.points.every(pair))) return
  const p = raw.placement ?? neutral
  if (!Object.keys(neutral).every(k => Number.isFinite(p[k as keyof Placement])) || p.size < 50 || p.size > 160) return
  if (!raw.issues && !raw.anchors && !raw.placement && !raw.points) return
  const labels = raw.issues ?? []
  if (!Array.isArray(labels) || !labels.every(i => issues.includes(i))) return
  return { issues:labels, placement:p, anchors:raw.anchors, points:raw.points }
}

// Eye centres in the model are means of the six lid landmarks. Preserve
// the original rounding and move a centre only by the change in its mean.
export function corrected(sample: Preview, points?: Point[]): Preview {
  if (!points || !sample.eyes || !sample.points) return sample
  const centre = (i: number): Point => {
    const [x,y] = sample.eyes![i]
    const start = 11+6*i
    const delta = (j: number) => points.slice(start,start+6).reduce((sum,p,k) =>
      sum+p[j]-sample.points![start+k][j],0)/6
    return [x+delta(0),y+delta(1)]
  }
  return {...sample,points,eyes:[centre(0),centre(1)]}
}

// Similarity transform in normalized crop coordinates, around the eyes.
export function place([x,y]: Point, [cx,cy]: Point, p: Placement, inverse = false): Point {
  const angle = p.rotation*Math.PI/180*(inverse ? -1 : 1)
  const scale = inverse ? 100/p.size : p.size/100
  const dx = x-cx-(inverse ? p.x : 0), dy = y-cy-(inverse ? p.y : 0)
  return [cx+scale*(dx*Math.cos(angle)-dy*Math.sin(angle))+(inverse ? 0 : p.x),
    cy+scale*(dy*Math.cos(angle)+dx*Math.sin(angle))+(inverse ? 0 : p.y)]
}
