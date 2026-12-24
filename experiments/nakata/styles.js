const $ = id => document.getElementById(id)
for (const name of Object.keys(palettes)) $('palette').add(new Option(name,name))
async function choose(row) {
  const img = new Image()
  img.src='data:image/jpeg;base64,'+row.src
  await img.decode()
  return choosePalette(img,row.mask.outline)
}

function avatar(row,variant,small){
  const photo='<img alt="" src="data:image/jpeg;base64,'+row.src+'">'
  if(variant===0) return '<figure>'+photo+'</figure>'
  const p=row.mask, active=variant===2 || $('isolate').checked
  const fx=active ? styleMask(row,{small, optical:$('optics').checked, shade:$('shadow').value, sparkle:$('spark').checked}) : {weight:Math.max(p.stroke,small?24/36:0),shade:'off',fill:p.fill,spark:p.star}
  if(variant===1) fx.shade='off'
  const [ink,rim,gold]=palettes[active?$('palette').value||row.auto:'Midnight']
  const id='a'+row.id+'v'+variant+(small?'s':'l')
  const w=fx.weight
  const material=active && $('material').checked
  const light=fx.side<0?'100%':'0%'
  return `<figure>${photo}<svg viewBox="0 0 24 24" stroke-linejoin="round">
    <defs>
      <clipPath id="${id}"><path d="${fx.clip||p.outline}"/></clipPath>
      <linearGradient id="${id}g" x1="${light}" x2="${fx.side<0?'0%':'100%'}" y1="100%" y2="0%">
        <stop stop-color="#151021" stop-opacity=".36"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/>
        <stop offset="1" stop-color="#fff5ec" stop-opacity=".24"/>
      </linearGradient>
    </defs>
    ${fx.shade==='off'?'':`<path d="${fx.shadow}" clip-path="url(#${id})" fill="#351936" opacity=".43" fill-rule="evenodd" style="mix-blend-mode:multiply"/>`}
    <path d="${p.outline}" stroke="#151726" stroke-opacity=".72" stroke-width="${w*1.65}" fill="none"/>
    <path d="${fx.fill}" fill="${ink}" fill-rule="evenodd"/>
    ${material?`<path d="${fx.fill}" fill="url(#${id}g)" fill-rule="evenodd"/>`:''}
    <path d="${p.outline}" fill="none" stroke="${rim}" stroke-width="${w}"/>
    <path class="${active?'glint':''}" d="${fx.spark}" fill="${gold}" stroke="#141626" stroke-width="${w*.46}" style="transform-box:fill-box;transform-origin:center"/>
  </svg></figure>`
}
function render(){
  $('middle').textContent=$('isolate').checked?'Bez stínu':'Flexible + Lids'
  document.body.classList.toggle('compact',$('small').checked)
  document.querySelector('main').innerHTML=samples.map(r=>{
    const name=$('palette').value||r.auto
    const [ink,rim]=palettes[name]
    const strip=small=>[0,1,2].map(n=>avatar(r,n,small)).join('')
    return `<article>${strip(false)}<aside><small>#${r.id}　<i style="background:${ink};border-color:${rim}"></i>${name}</small><div>${strip(true)}</div></aside></article>`
  }).join('')
}
$('flash').onclick=()=>{
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return
  document.querySelectorAll('.glint').forEach(el=>el.animate([
    {transform:'scale(1)'},{transform:'scale(1.23)',fill:'#fffbe5',offset:.36},{transform:'scale(1)'}
  ],{duration:450,easing:'ease-out'}))
}
Promise.all(samples.map(async r=>{r.auto=await choose(r).catch(()=>'Midnight')})).then(()=>{
  document.querySelector('header').onchange=render
  render()
})
