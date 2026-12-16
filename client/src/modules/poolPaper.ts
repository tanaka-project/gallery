// Fixed artwork only. No pool names, board URLs or other external data enter SVG.
const inks = [
  ['#f6ead3', '#89473b', '#e37359'],
  ['#e1ece9', '#24575b', '#589b94'],
  ['#eee5f2', '#554363', '#98759f'],
  ['#ecd5b7', '#644036', '#bd7045']
]
// Two cloth and ribbon combinations per paper stock.
const bindings = [
  [['#ad5253', '#f4aa52'], ['#347875', '#ec7765']],
  [['#357573', '#ec7664'], ['#486486', '#e3a34b']],
  [['#745685', '#db7995'], ['#52669b', '#e6ab55']],
  [['#984e3f', '#4b9990'], ['#544f72', '#e77854']]
]
const patterns = [
  '<path d="M0 12 12 0l12 12-12 12Z M6 12l6-6 6 6-6 6Z"/>',
  '<path d="M0 24a12 12 0 0 1 24 0M4 24a8 8 0 0 1 16 0M0 0v12a12 12 0 0 1 12 12 12 12 0 0 1 12-12V0"/>',
  '<path d="M0 0l24 24M24 0 0 24"/><circle cx="12" cy="12" r="6"/>',
  '<path d="M12 0q0 12 12 12-12 0-12 12Q12 12 0 12 12 12 12 0Z"/>'
]

// 田中書店, drawn as a small shop seal so it also renders without CJK fonts.
const seal = `<g fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
  <path d="M3 4h26v25H3ZM16 4v25M3 16h26"/>
  <path transform="translate(36)" d="M3 8h26v15H3ZM16 1v30"/>
  <path transform="translate(72)" d="M6 4h20v8H6M2 8h28M5 16h22M2 20h28M16 1v19M6 23h20v8H6ZM6 27h20"/>
  <path transform="translate(108)" d="M16 1v5M30 6H5v10Q5 26 2 30M18 10v11M18 14h11M10 21h17v9H10Z"/>
</g>`
const stamp = `<g fill="none" stroke-width="4" stroke-linecap="round">
  <circle r="35" stroke-width="2"/>
  <path d="M-21 0Q0-26 21 0 0 26-21 0ZM-16-16 16 16"/>
  <circle r="5"/>
</g>`

export function poolPaper(key: string) {
  let seed = 0
  for (const char of key) seed = Math.imul(seed, 31) + char.charCodeAt(0)
  const stock = (seed >>> 0) % designs.length
  const pair = bindings[stock]
  const [spine, ribbon] = pair[(Math.imul(seed, 0x9e3779b1) >>> 16) % pair.length]
  return { ...designs[stock], spine, ribbon }
}

const designs = inks.map(([paper, ink, accent], index) => {
  function sheet(kind: 'jacket' | 'page' | 'photo') {
    const photo = kind === 'photo'
    const jacket = kind === 'jacket'
    const pattern = photo
      ? `<pattern id="print" width="157" height="46" patternUnits="userSpaceOnUse" patternTransform="rotate(-32)">
          <text x="5" y="24" fill="${ink}" font-size="15" font-weight="bold" letter-spacing="2">TANAKA PHOTO</text>
        </pattern>`
      : `<pattern id="print" width="24" height="24" patternUnits="userSpaceOnUse" stroke="${accent}" fill="none">${patterns[index]}</pattern>`
    const art = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="408" font-family="sans-serif">
      <defs>${pattern}</defs>
      <rect width="300" height="408" fill="${paper}"/>
      <rect width="300" height="408" fill="url(#print)" opacity="${jacket ? .34 : .18}"/>
      <g transform="translate(150 204)" fill="${paper}" stroke="${ink}">
        ${jacket ? `<rect x="-107" y="-81" width="214" height="162" rx="8" stroke-width="3"/>
          <rect x="-101" y="-75" width="202" height="150" rx="4"/>
          <g transform="translate(0 -38) scale(.7)">${stamp}</g>
          <g transform="translate(-79 -2) scale(1.13)">${seal}</g>
          <text text-anchor="middle" y="58" fill="${ink}" stroke="none" font-size="13" letter-spacing="3">TANAKA BOOKS</text>`
          : `<circle r="40" stroke="none"/>${stamp}`}
      </g>
    </svg>`
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(art)
  }
  return { jacket: sheet('jacket'), page: sheet('page'), photo: sheet('photo') }
})
