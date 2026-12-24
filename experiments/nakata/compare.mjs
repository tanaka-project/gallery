import fs from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { fitSurface } from '../../client/src/modules/nakataSurface.ts'
import { headPose, maskPaths } from '../../client/src/modules/nakata.ts'
import { corrected,readReview } from '../../client/src/modules/nakataReview.ts'
import { shell,coverage } from '../../client/src/modules/nakataShell.ts'

const root = new URL('./out/examples/',import.meta.url)
const modes = ['Hybrid','Rigid','Flexible','Lids']
// The phone occludes the face. Keep it visible but out of the scores.
function groupFor(name,issues = []) {
  if (name.startsWith('20261223-205158-')) return 'Mimo hodnocení'
  if (name.startsWith('20261223-205114-')) return 'Profil'
  if (issues.includes('Looks good')) return 'Kontrola'
  if (issues.includes('Unsure')) return 'Nejisté'
  if (issues.includes('Detection')) return 'Detekce'
  if (issues.includes('Shape')) return issues.includes('Placement') ? 'Tvar a poloha' : 'Tvar'
  return issues.includes('Placement') ? 'Poloha' : 'Další'
}
const rows = []
console.log('Example',...modes,'(lid points inside openings, original then corrected)')
for (const name of fs.readdirSync(root).sort()) {
  if (!/^\d{8}-\d{6}-\d+$/.test(name)) continue
  const dir = new URL(name+'/',root)
  const read = file => JSON.parse(fs.readFileSync(new URL(file,dir)))
  const data = read('fit.json')
  if (!data.eyes || data.reason) continue
  const latest = fs.readdirSync(dir).filter(f=>/^reference-.*\.json$/.test(f)).sort().at(-1)
  const review = latest && readReview(read(latest))
  const src = fs.readFileSync(new URL('crop.jpg',dir)).toString('base64')
  function render(a) {
    return modes.map(mode=>{
      const p = mode === 'Hybrid' ? maskPaths(a.eyes,0,256,mode,a) : shell(a,mode,256)
      const holes = p.fill.split('M').slice(2)
      const hits = holes.flatMap((h,i)=>coverage('M'+h,a.points.slice(11+6*i,17+6*i)))
      if (/NaN|Infinity/.test(JSON.stringify(p))) throw Error('Invalid projection')
      return { ...p,hits:hits.filter(Boolean).length }
    })
  }
  const id = rows.length+1
  const reference = review && (review.anchors || review.placement.x || review.placement.y ||
    review.placement.rotation || review.placement.yaw || review.placement.size !== 100)
    ? maskPaths(data.eyes,0,256,'Hybrid',data,false,review.anchors,review.placement) : null
  const raw = render(data)
  const refit = review?.points && render(corrected(data,review.points))
  const group = groupFor(name,review?.issues)
  rows.push({id,group,src,eyes:data.eyes,yaw:fitSurface(data,headPose(data).pitch)?.yaw ?? 0,reference,raw,refit,points:data.points,edits:review?.points})
  if (group !== 'Mimo hodnocení') console.log(id,raw.map(p=>p.hits).join(' '),refit?.map(p=>p.hits).join(' ') ?? '')
}
const template = fs.readFileSync(new URL('./comparison.html',import.meta.url),'utf8')
fs.writeFileSync(new URL('./out/Comparison.html',import.meta.url),
  template.replace('/*DATA*/',()=>JSON.stringify(rows).replaceAll('<','\\u003c')))

const styles = fs.readFileSync(new URL('./styles.html',import.meta.url),'utf8')
const shared = fs.readFileSync(new URL('../../client/src/modules/nakataStyle.ts',import.meta.url),'utf8')
const script = stripTypeScriptTypes(shared).replace(/^export /gm,'') + '\n' + fs.readFileSync(new URL('./styles.js',import.meta.url),'utf8')
const samples = rows.map(({id,src,eyes,yaw,points,raw})=>({id,src,eyes,yaw,points,mask:raw[3]}))
fs.writeFileSync(new URL('./out/Styles.html',import.meta.url),
  styles.replace('/*SCRIPT*/',()=>script).replace('/*DATA*/',()=>JSON.stringify(samples).replaceAll('<','\\u003c')))
