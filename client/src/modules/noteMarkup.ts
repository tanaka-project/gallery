import { h, type VNodeChild } from 'vue'

// Rebuild board markup as Vue nodes with the vocabulary of Danbooru's note
// sanitizer (app/logical/note_sanitizer.rb). Board HTML, event attributes and
// anything that loads a resource never reach the live document. Positioned
// content stays inside its note: the layer clips it and each note stacks alone.
const tags = new Set(('code center tn h1 h2 h3 h4 h5 h6 a span div blockquote br p ul li ol em strong small big b i ' +
  'font u s pre ruby rb rt rp rtc sub sup hr wbr').split(' '))
const dropped = new Set(['style', 'script', 'iframe', 'object', 'template', 'svg', 'math'])
const properties = new Set(('align-items background background-clip -webkit-background-clip background-color background-image ' +
  'background-size border border-color border-image border-radius border-style border-width ' +
  'border-top border-right border-bottom border-left border-top-color border-right-color border-bottom-color border-left-color ' +
  'border-top-style border-right-style border-bottom-style border-left-style border-top-width border-right-width ' +
  'border-bottom-width border-left-width border-top-left-radius border-top-right-radius border-bottom-left-radius ' +
  'border-bottom-right-radius top right bottom left box-shadow color display filter flex flex-direction flex-flow float ' +
  'font font-family font-size font-size-adjust font-style font-variant font-weight height width min-width inset ' +
  'justify-content letter-spacing line-height margin margin-top margin-right margin-bottom margin-left mask-composite ' +
  '-webkit-mask opacity outline overflow padding padding-top padding-right padding-bottom padding-left paint-order ' +
  'perspective perspective-origin position text-align text-decoration text-decoration-thickness text-indent ' +
  'text-orientation text-shadow text-transform text-wrap transform -webkit-transform transform-origin ' +
  '-webkit-text-fill-color -webkit-text-stroke -webkit-text-stroke-color -webkit-text-stroke-width white-space ' +
  'word-break word-spacing word-wrap overflow-wrap writing-mode vertical-align visibility z-index').split(' '))
const keywords: Record<string, RegExp> = {
  position: /^(absolute|relative)$/,
  display: /^(inline|block|inline-block|flex|inline-flex|grid|inline-grid|table|inline-table|table-cell|table-row)$/
}
const functions = new Set(('rgb rgba hsl hsla calc min max clamp linear-gradient radial-gradient conic-gradient ' +
  'repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient blur brightness contrast drop-shadow ' +
  'grayscale hue-rotate invert opacity saturate sepia matrix matrix3d perspective rotate rotate3d rotatex rotatey ' +
  'rotatez scale scale3d scalex scaley scalez skew skewx skewy translate translate3d translatex translatey ' +
  'translatez').split(' '))
const variables: Record<string, string> = {
  '--body-background-color': 'hsl(var(--surface))', '--text-color': 'hsl(var(--neutral-light))',
  '--link-color': 'hsl(var(--link))', '--artist-tag-color': 'salmon', '--copyright-tag-color': 'violet',
  '--character-tag-color': 'lightgreen'
}

// Danbooru's own note fonts, from Google Fonts. Scary and Childlike have no
// Google release, so the nearest brush and handwriting faces stand in.
const fonts: Record<string, { family: string; axes?: string }> = {
  comic: { family: 'Comic Relief', axes: 'wght@400;700' },
  mono: { family: 'IBM Plex Mono', axes: 'ital,wght@0,400;0,700;1,400;1,700' },
  'slab serif': { family: 'Rokkitt', axes: 'wght@400;700' },
  'slab sans': { family: 'Anton' },
  narrow: { family: 'Archivo Narrow', axes: 'ital,wght@0,400;0,700;1,400;1,700' },
  'formal serif': { family: 'Lora', axes: 'ital,wght@0,400;0,700;1,400;1,700' },
  print: { family: 'Kalam', axes: 'wght@400;700' },
  hand: { family: 'Indie Flower' },
  'formal cursive': { family: 'Petit Formal Script' },
  blackletter: { family: 'Manufacturing Consent' },
  scary: { family: 'Mansalva' },
  childlike: { family: 'Covered By Your Grace' }
}
const aliases: Record<string, string> = { 'comic sans ms': 'comic', rockwell: 'slab serif', impact: 'slab sans', 'arial narrow': 'narrow' }

// Browsers expand shorthands, so accept a longhand under its allowed shorthand.
export function permittedProperty(property: string) {
  if (properties.has(property)) return property
  if (/^(-webkit-)?mask-/.test(property)) return '-webkit-mask'
  for (let name = property; name.lastIndexOf('-') > 0;) {
    name = name.slice(0, name.lastIndexOf('-'))
    if (properties.has(name) && !keywords[name]) return name
  }
}

function safeValue(value: string) {
  if (/[^\p{L}\p{N}_\s.,%#()'"+*/-]/u.test(value)) return false
  return Array.from(value.matchAll(/([\w-]+)\(/g)).every(m => functions.has(m[1].toLowerCase()))
}

export function noteFontFamily(value: string) {
  const families: string[] = []
  const list = value.split(',').map(item => {
    const name = item.trim().replace(/^(['"])(.*)\1$/, '$2').replace(/\s+/g, ' ').toLowerCase()
    const font = fonts[aliases[name] ?? name]
    if (!font) return item.trim()
    families.push(font.family)
    return `"${font.family}"`
  })
  return { value: list.join(', '), families }
}

// Returns the value to apply, or nothing when the declaration is not allowed.
export function noteDeclaration(property: string, value: string) {
  const name = permittedProperty(property)
  if (!name || (keywords[name] && !keywords[name].test(value))) return
  const variable = value.match(/^var\((--[\w-]+)\)$/)
  if (variable) return variables[variable[1]]
  if (!safeValue(value)) return
  return value
}

const loaded = new Set<string>()
export function loadNoteFonts(families: Iterable<string>) {
  const names = Array.from(new Set(families)).filter(family => !loaded.has(family)).sort()
  if (!names.length) return
  names.forEach(family => loaded.add(family))
  const query = names.map(family => {
    const font = Object.values(fonts).find(f => f.family === family)!
    return 'family=' + encodeURIComponent(family).replace(/%20/g, '+') + (font.axes ? ':' + font.axes : '')
  })
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = 'https://fonts.googleapis.com/css2?' + query.join('&') + '&display=swap'
  document.head.append(link)
}

function styles(el: HTMLElement, families?: string[]) {
  const result: Record<string, string> = {}
  if (['left', 'center', 'right'].includes(el.getAttribute('align') ?? '')) result['text-align'] = el.getAttribute('align')!
  const color = el.localName === 'font' ? el.getAttribute('color') : null
  if (color && /^#?[\w]+$/.test(color)) result.color = color
  for (const key of Array.from(el.style)) {
    let value = noteDeclaration(key, el.style.getPropertyValue(key))
    if (value === undefined) continue
    if (key === 'font-family') {
      const font = noteFontFamily(value)
      families?.push(...font.families)
      value = font.value
    }
    result[key] = value
  }
  return result
}

// Danbooru copies these from .note-box-attributes onto the note itself.
function boxStyles(style: Record<string, string>) {
  const box: Record<string, string> = {}
  const align: Record<string, string> = {}
  const background = style['background-color']
  if (background && !/^(rgba|hsla)\(|^transparent$/.test(background)) box['background-color'] = background
  for (const [key, value] of Object.entries(style)) if (/^border(-\w+-\w+)?-radius$/.test(key)) box[key] = value
  const rotation = style.transform?.match(/rotate\([^)]+\)/)
  if (rotation) box.transform = rotation[0]
  if (style['justify-content']) align['justify-content'] = style['justify-content']
  if (style['align-items']) align['align-items'] = style['align-items']
  return { box, align }
}

export function noteSearchText(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[_\s]+/g, ' ').trim()
}

export function noteMarkup(body: string, base: string) {
  const template = document.createElement('template')
  template.innerHTML = body
  const attributes = template.content.querySelector<HTMLElement>('.note-box-attributes')
  const { box, align } = boxStyles(attributes ? styles(attributes) : {})
  const level = Number(Array.from(attributes?.classList ?? []).find(c => /^level-[1-5]$/.test(c))?.slice(6) ?? 0)
  function children(parent: Node, depth = 0): VNodeChild[] {
    if (depth > 40) return [parent.textContent]
    return Array.from(parent.childNodes, (node): VNodeChild => {
      // Danbooru turns every authored line break into <br>.
      if (node.nodeType === Node.TEXT_NODE) {
        return (node.textContent ?? '').split(/\r\n|\r|\n/).flatMap((line, i) => i ? [h('br'), line] : [line])
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return null
      const el = node as HTMLElement
      const tag = el.localName
      if (dropped.has(tag)) return null
      const content = children(el, depth + 1)
      if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return content
      const style = styles(el)
      const title = el.getAttribute('title') ?? undefined
      const props = { style, title, class: el.classList.contains('tn') ? 'tn' : undefined }
      if (tag === 'a') {
        try {
          const url = new URL(el.getAttribute('href') ?? '', base)
          if (url.protocol === 'https:') return h('a', { ...props, href: url.href, target: '_blank', rel: 'noreferrer' }, content)
        } catch { /* Keep the label. */ }
      }
      if (!tags.has(tag)) return content
      const size = tag === 'font' && /^[+-]?[1-7]$/.test(el.getAttribute('size') ?? '') ? el.getAttribute('size') : undefined
      return h(tag, { ...props, size }, content)
    })
  }
  const formatted = Boolean(template.content.querySelector('[style], font, [color], tn, .tn'))
  const render = () => children(template.content)
  // Collect the fonts now, so they can load before the note opens.
  const families: string[] = []
  template.content.querySelectorAll<HTMLElement>('[style]').forEach(el => styles(el, families))
  // Read only the label, keeping word boundaries across authored line breaks.
  const label = template.content.cloneNode(true) as DocumentFragment
  label.querySelectorAll(Array.from(dropped).join(', ')).forEach(el => el.remove())
  label.querySelectorAll('br, div, p, li, tn').forEach(el => el.after(' '))
  const text = noteSearchText(label.textContent ?? '')
  return { formatted, text, box, align, level, fonts: Array.from(new Set(families)), render }
}
