import { h, type VNodeChild } from 'vue'

// Rebuild a small formatting vocabulary as Vue nodes. Neither board HTML,
// arbitrary attributes nor resource-loading CSS reach the live document.
const tags = new Set('div span b i u s strong em small big sub sup ruby rt rp br center font code pre'.split(' '))
const properties = new Set(('color background-color font-size font-weight font-style font-family line-height letter-spacing ' +
  'text-align text-decoration text-shadow white-space vertical-align border-radius border border-bottom ' +
  'margin margin-left margin-right margin-top margin-bottom padding padding-left padding-right padding-top padding-bottom ' +
  'width height display align-items justify-content').split(' '))
const variables: Record<string, string> = {
  '--body-background-color': 'hsl(var(--surface))', '--text-color': 'hsl(var(--neutral-light))',
  '--link-color': 'hsl(var(--link))', '--artist-tag-color': 'salmon', '--copyright-tag-color': 'violet',
  '--character-tag-color': 'lightgreen'
}

function styles(el: HTMLElement, box: boolean) {
  const result: Record<string, string> = {}
  if (['left', 'center', 'right'].includes(el.getAttribute('align') ?? '')) result['text-align'] = el.getAttribute('align')!
  for (const key of Array.from(el.style)) {
    const value = el.style.getPropertyValue(key)
    if (box && key === 'transform' && /^rotate\(-?[\d.]+deg\)$/.test(value)) result.transform = value
    if (!properties.has(key) && key !== 'background-image' && !/^border-(top|bottom|left|right)-(color|width|style)$/.test(key) &&
      !/^border-(top|bottom)-(left|right)-radius$/.test(key)) continue
    if (key === 'background-image' && !value.startsWith('linear-gradient(')) continue
    if (key === 'display' && !/^(flex|block|inline|inline-block|table|table-cell|table-row)$/.test(value)) continue
    const variable = value.match(/^var\((--[\w-]+)\)$/)
    if (variable && variables[variable[1]]) result[key] = variables[variable[1]]
    else if (!/[^\w\s.,%#()'"-]/.test(value) && Array.from(value.matchAll(/([\w-]+)\(/g)).every(m => /^(rgba?|hsla?|linear-gradient)$/.test(m[1]))) result[key] = value
  }
  return result
}

export function noteSearchText(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[_\s]+/g, ' ').trim()
}

export function noteMarkup(body: string, base: string) {
  const template = document.createElement('template')
  template.innerHTML = body
  const box = template.content.querySelector<HTMLElement>('.note-box-attributes')
  box?.remove()
  function children(parent: Node, depth = 0): VNodeChild[] {
    if (depth > 32) return [parent.textContent]
    return Array.from(parent.childNodes, (node): VNodeChild => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent
      if (node.nodeType !== Node.ELEMENT_NODE) return null
      const el = node as HTMLElement
      const tag = el.localName
      if (['style', 'script', 'iframe', 'object', 'template', 'svg', 'math'].includes(tag)) return null
      const content = children(el, depth + 1)
      if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml') return content
      const style = styles(el, false)
      if (tag === 'a') {
        try {
          const url = new URL(el.getAttribute('href') ?? '', base)
          if (url.protocol === 'https:') return h('a', { style, href: url.href, target: '_blank', rel: 'noreferrer' }, content)
        } catch { /* Keep the label. */ }
      }
      if (!tags.has(tag)) return content
      const size = tag === 'font' && /^[+-]?[1-7]$/.test(el.getAttribute('size') ?? '') ? el.getAttribute('size') : undefined
      return h(tag, { style, size }, content)
    })
  }
  const formatted = Boolean(template.content.querySelector('[style], font, [color]'))
  // Read only the label, keeping word boundaries across authored line breaks.
  const label = template.content.cloneNode(true) as DocumentFragment
  label.querySelectorAll('style, script, iframe, object, template, svg, math').forEach(el => el.remove())
  label.querySelectorAll('br, div, p').forEach(el => el.after(' '))
  const text = noteSearchText(label.textContent ?? '')
  return { formatted, text, box: box ? styles(box, true) : {}, render: () => children(template.content) }
}
