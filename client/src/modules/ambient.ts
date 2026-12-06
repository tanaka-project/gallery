import { mediaReferrer } from '@/modules/preferences'

// The ambient glow behind a post: the preview is drawn down to 3 x 3 pixels
// and its edge colours become radial gradients anchored around the picture,
// so the warmth comes from the picture itself. No blurred copy and no filter.
//
// Reading pixels needs a CORS-enabled image. The preview loads separately
// with crossOrigin = 'anonymous'; a board whose CDN sends no
// Access-Control-Allow-Origin fails here and simply gets no glow. The visible
// image never carries the attribute, so it still loads from such boards.

const cache = new Map<string, Promise<string>>()

function average(data: Uint8ClampedArray, cells: number[]) {
  const sum = [0, 0, 0]
  for (const cell of cells) for (let c = 0; c < 3; c++) sum[c] += data[cell * 4 + c]
  return `rgb(${sum.map((value) => Math.round(value / cells.length)).join(' ')})`
}

function sample(src: string) {
  return new Promise<string>((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.referrerPolicy = mediaReferrer(src)
    image.decoding = 'async'
    image.onerror = () => reject(new Error('The preview could not be loaded with CORS.'))
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 3
        canvas.height = 3
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('No 2D canvas.')
        context.drawImage(image, 0, 0, 3, 3)
        // Throws a SecurityError when the CDN did not allow the read.
        const { data } = context.getImageData(0, 0, 3, 3)
        const glow = (color: string, at: string, size: string) => `radial-gradient(${size} at ${at}, ${color}, transparent)`
        resolve([
          glow(average(data, [0, 3, 6]), '22% 50%', '40% 60%'),
          glow(average(data, [2, 5, 8]), '78% 50%', '40% 60%'),
          glow(average(data, [0, 1, 2]), '50% 18%', '55% 40%'),
          glow(average(data, [6, 7, 8]), '50% 82%', '55% 40%'),
          glow(average(data, [4]), '50% 50%', '45% 45%'),
        ].join(', '))
      } catch (reason) {
        reject(reason)
      }
    }
    image.src = src
  })
}

export function ambientGlow(src: string): Promise<string> {
  let glow = cache.get(src)
  if (!glow) {
    glow = sample(src)
    glow.catch(() => cache.delete(src))
    cache.set(src, glow)
    if (cache.size > 40) cache.delete(cache.keys().next().value!)
  }
  return glow
}

// Off the critical path: sample once the browser is idle.
export function whenIdle(task: () => void) {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(task, { timeout: 800 })
  else setTimeout(task, 200)
}
