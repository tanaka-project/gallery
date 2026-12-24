import test from 'node:test'
import assert from 'node:assert/strict'
import { faceWrap, wrapPoint, headPose, perspective, projection, maskPaths, phantomContours } from '../src/modules/nakata.ts'

const eyes = [[.24,.49],[.64,.33]]

test('both cutout centres stay on the eyes for all supported perspective strengths', () => {
  for (const skew of [-.12, 0, .12]) {
    const project = projection(eyes, skew)
    for (const i of [0,1]) {
      const [x,y] = project([i ? 16.5 : 7.5, 12.25])
      assert.ok(Math.hypot(x/24-eyes[i][0], y/24-eyes[i][1]) < 1e-6)
    }
  }
})

test('perspective changes the outline but preserves rim weight at each size', () => {
  for (const width of [28, 36, 44, 256, 331.5]) {
    const flat = maskPaths(eyes, 0, width)
    for (const skew of [-.12, .12]) {
      const depth = maskPaths(eyes, skew, width)
      assert.notEqual(depth.outline, flat.outline)
      assert.equal(depth.stroke, flat.stroke)
      assert.ok(depth.stroke * width / 24 >= 1)
    }
  }
})

test('larger side follows eyelid spans, with flat fallback for a weak point', () => {
  const arc = w => Array.from({length:6}, (_, i) => [i*w/5,.4])
  const result = {eyes, points:[...Array(11),...arc(.25),...arc(.14)],peaks:Array(28).fill(.8)}
  assert.ok(perspective(result) > 0)
  result.points = [...Array(11),...arc(.14),...arc(.25)]
  assert.ok(perspective(result) < 0)
  result.peaks[12] = .2
  assert.equal(perspective(result),0)
})

test('Tailored keeps a tilted wink at minimum size and expands only the open eye', () => {
  const base = phantomContours({})
  const height = points => Math.max(...points.map(p => p[1]))-Math.min(...points.map(p => p[1]))
  assert.ok(Math.abs(height(base.left)/height(phantomContours().left)-.8) < 1e-8)
  for (const k of [-.12, 0, .12]) {
    const project = projection(eyes,k)
    const points = Array(28).fill([0,0])
    const peaks = Array(28).fill(1)
    for (const i of [0,1]) {
      const lid = [-3,0,3,3,0,-3].map((x,j) =>
        project([7.5+9*i+x,12.25+(i ? (j<3 ? -3 : 3) : x*.4)]).map(n => n/24))
      points.splice(11+6*i,6,...lid)
    }
    const fitted = phantomContours({ eyes, points, peaks },k)
    assert.deepEqual(fitted.left,base.left)
    assert.notDeepEqual(fitted.right,base.right)
    fitted.right.forEach(([x,y],j) => {
      const [a,b] = base.right[j]
      assert.ok(Math.abs(x-16.5) >= Math.abs(a-16.5)-1e-8)
      assert.ok(Math.abs(y-12.25) >= Math.abs(b-12.25)-1e-8)
    })
    peaks[18] = .2
    assert.deepEqual(phantomContours({ eyes, points, peaks },k),base)
  }
})

test('Pose isolates a tilted wink, respects roll and drops unsupported axes', () => {
  const points = Array(28).fill([.5,.5])
  const peaks = Array(28).fill(1)
  const result = { eyes: [[0,0],[1,0]], points, peaks }
  points[0] = [-.8,-.2]
  points[4] = [1.4,-.2]
  points[2] = [.5,1]
  points[23] = [.7,.45]
  points.fill([.5,-.54],5,11)
  points.fill([.5,.66],24,28)
  for (let i=0;i<6;i++) {
    points[11+i] = [i*.15-.375,i*.08]
    points[17+i] = [1+(i%3-1)*.15,i<3 ? -.2 : .2]
  }
  const pose = headPose(result)
  assert.ok(pose.yaw > 0 && pose.pitch > 0)
  peaks[11] = 0
  assert.deepEqual(headPose(result),pose)
  const rotate = ([x,y]) => [-y,x]
  assert.deepEqual(headPose({eyes:result.eyes.map(rotate),points:points.map(rotate),peaks}),pose)
  peaks.fill(0)
  peaks[23] = 1
  assert.deepEqual(headPose(result),{ yaw:0, pitch:0 })
})

test('combined projection preserves both anchors and recovers the same lid geometry', () => {
  function contours(k,pitch) {
    const project = projection(eyes,k,pitch)
    const points = Array(28).fill([0,0])
    for (const i of [0,1]) {
      const centre = i ? 16.5 : 7.5
      const [x,y] = project([centre,12.25])
      assert.ok(Math.hypot(x/24-eyes[i][0],y/24-eyes[i][1]) < 1e-8)
      for (let j=0;j<6;j++) {
        points[11+6*i+j] = project([centre+(j%3-1)*2.7,12.25+(j<3 ? -2 : 2)]).map(n=>n/24)
      }
    }
    return phantomContours({eyes,points,peaks:Array(28).fill(1)},k,pitch)
  }
  const base = contours(0,0)
  for (const k of [-.12,.12]) for (const pitch of [-.09,.09]) {
    const shape = contours(k,pitch)
    for (const key of ['rim','left','right']) {
      shape[key].flat().forEach((n,i) => assert.ok(Math.abs(n-base[key].flat()[i]) < 1e-7))
    }
  }
})

test('Wrap leaves the near eye fixed and compresses the far wing without folding', () => {
  for (const side of [-1,1]) {
    const points = Array(28).fill([.5,0])
    points[0] = [-.5-.4*side,0]
    points[1] = [-.2-.3*side,.5]
    points[3] = [1.2-.3*side,.5]
    points[4] = [1.5-.4*side,0]
    points[23] = [.5+.3*side,.31]
    points[2] = [.5+.15*side,1]
    const result = {points, peaks:Array(28).fill(.9), eyes:[[0,0],[1,0]]}
    const { yaw } = headPose(result)
    const amount = faceWrap(result,yaw)
    assert.ok(amount > .5)
    const at = x => side*(wrapPoint([12+side*x,12.25],side*amount)[0]-12)
    assert.equal(at(-4.5),-4.5)
    assert.ok(at(0) > 0 && at(0) < 1.5)
    assert.ok(at(-2) > -2)
    for (let x = -11; x <= 11; x += .1) assert.ok(at(x+.1) > at(x))
    assert.ok(at(4.5) < 4.5 && at(9) > at(4.5) && at(9) < 2*at(4.5))
    const render = mode => maskPaths(result.eyes,0,36,mode,result)
    assert.notDeepEqual(render('Wrap'),render('Pose'))
    result.peaks[2] = .2
    assert.deepEqual(render('Wrap'),render('Pose'))
    result.peaks[2] = .9
    points[23] = [.5,.31]
    points[2] = [.5,1]
    assert.deepEqual(render('Wrap'),render('Pose'))
  }
})

test('Surface keeps turning with a weak chin, mirrors the mesh and falls back without corroboration', async () => {
  const {fitSurface,surfaceProjection} = await import('../src/modules/nakataSurface.ts')
  const result = {eyes:[[0,0],[1,0]],points:Array(28).fill([.5,0]),peaks:Array(28).fill(.1)}
  const render = mode => maskPaths(result.eyes,0,36,mode,result,true)
  result.points[23] = [1,.3]
  result.peaks[23] = 1
  assert.deepEqual(render('Surface'),render('Pose'))
  result.points[0] = [-.9,0]
  result.points[4] = [1.1,0]
  result.peaks[0] = result.peaks[4] = 1
  const fit = fitSurface(result,0)
  assert.ok(fit.yaw > .5)
  const paths = render('Surface')
  assert.ok(paths.grid.startsWith('M'))
  assert.doesNotMatch(JSON.stringify(paths), /NaN|Infinity/)
  const mirror = {...result,points:result.points.map(([x,y])=>[1-x,y])}
  ;[mirror.points[0],mirror.points[4]] = [mirror.points[4],mirror.points[0]]
  const opposite = fitSurface(mirror,0)
  const left = surfaceProjection(result.eyes,fit)
  const right = surfaceProjection(result.eyes,opposite)
  for (let x=1; x<23; x+=.1) {
    const [u,v] = left([x,10])
    const [a,b] = right([24-x,10])
    assert.ok(Math.abs(u+a-24)<1e-8 && Math.abs(v-b)<1e-8)
    assert.ok(left([x+.1,10])[0] >= u-1e-8)
  }
  assert.ok(left([12,12.25])[0] > 12)
  assert.ok(Math.abs(left([7.5,12.25])[0]) < 1e-8)
})

test('Hybrid moves the nose independently of the upper bridge and supports reference edits', () => {
  const sample = { eyes:[[.3,.4],[.7,.4]], points:Array(28).fill([.5,.4]), peaks:Array(28).fill(.1) }
  for (const side of [-1,1]) {
    const { points,peaks } = sample
    points[0] = [.1-side*.16,.4]
    points[4] = [.9-side*.16,.4]
    points[23] = [.5+side*.2,.54]
    peaks[0] = peaks[4] = peaks[23] = .9
    const render = target => maskPaths(sample.eyes,0,36,'Hybrid',sample,true,target)
    const paths = render()
    const { tip,bridge } = paths.anchors
    assert.ok((tip[0]-bridge[0])*side > .09)
    const before = structuredClone(paths.anchors)
    const moved = render({...before,tip:[.5,.6]})
    assert.notEqual(moved.outline,paths.outline)
    assert.ok(moved.outline.includes('12.000,14.400'))
    assert.deepEqual(render().anchors,before)
    assert.equal(render(before).fill,paths.fill)
    assert.doesNotMatch(moved.grid,/NaN|Infinity/)
  }
})

test('Review keeps rigid placement, detector corrections and issue labels independent', async () => {
  const {neutral,place,corrected,toggleIssue,readReview} = await import('../src/modules/nakataReview.ts')
  const pivot = [.42,.55], p = {...neutral,x:.08,y:-.04,rotation:27,size:124}
  const a = place(eyes[0],pivot,p), b = place(eyes[1],pivot,p)
  const restored = place(a,pivot,p,true)
  assert.ok(Math.hypot(restored[0]-eyes[0][0],restored[1]-eyes[0][1]) < 1e-10)
  assert.ok(Math.abs(Math.hypot(a[0]-b[0],a[1]-b[1])-1.24*Math.hypot(.4,.16)) < 1e-10)
  const sample = { eyes,points:Array(28).fill([.5,.5]) }
  const points = sample.points.slice()
  points[11] = [.56,.5]
  const fit = corrected(sample,points)
  assert.equal(fit.eyes[0][0],.25)
  assert.deepEqual(fit.eyes[1],eyes[1])
  assert.equal(sample.eyes[0][0],.24)
  const issues = toggleIssue(['Detection'],'Placement')
  assert.deepEqual(issues,['Detection','Placement'])
  assert.deepEqual(toggleIssue(issues,'Looks good'),['Looks good'])
  assert.deepEqual(toggleIssue(['Unsure'],'Shape'),['Shape'])
  assert.deepEqual(readReview({placement:p}).issues,[])
  assert.deepEqual(readReview({issues}).placement,neutral)
})

test('Private session uses a near-side sparkle, curved cast and visible lid points on both turns', async () => {
  const {shell,coverage} = await import('../src/modules/nakataShell.ts')
  const {styleMask} = await import('../src/modules/nakataStyle.ts')
  for (const sign of [-1,1]) {
    const points = Array(28).fill([.5,.4])
    const sample = { eyes:[[.34,.4],[.66,.4]], points, peaks:Array(28).fill(.9) }
    points[0] = [.18-.1*sign,.38]
    points[4] = [.82-.1*sign,.38]
    points[1] = [.24-.08*sign,.6]
    points[3] = [.76-.08*sign,.6]
    points[2] = [.5,.8]
    points[23] = [.5+.12*sign,.51]
    for (const i of [0,1]) {
      for (let j=0;j<6;j++) {
        const a = j*Math.PI/3
        points[11+i*6+j] = [sample.eyes[i][0]+.08*Math.cos(a),.4+.047*Math.sin(a)]
      }
    }
    const base = shell(sample,'Flexible',36)
    const mask = shell(sample,'Lids',36)
    assert.equal(base.outline,mask.outline)
    const style = styleMask({...sample,mask,yaw:mask.yaw})
    assert.equal(style.side,-sign)
    assert.match(style.shadow,/Q/)
    assert.match(style.clip,/Q/)
    assert.doesNotMatch(JSON.stringify(style),/NaN|Infinity/)
    assert.ok(style.weight*36/24 >= 1)
    for (const i of [0,1]) {
      const lids = points.slice(11+6*i,17+6*i)
      const hits = p => coverage('M'+p.fill.split('M')[2+i],lids)
      assert.ok(hits(base).every((hit,j)=>!hit || hits(mask)[j]))
    }
    sample.peaks.fill(0)
    assert.deepEqual(shell(sample,'Lids',36),maskPaths(sample.eyes,0,36,'Pose',sample))
  }
})
