// Client-side image preparation for reverse image search:
// 1. Compute MD5 of the original bytes (for exact-file lookup on any board).
// 2. Downscale via canvas to max 1000 px JPEG (85%) to strip EXIF metadata and
//    keep uploads fast and well within IQDB / SauceNAO limits.

const md5Shifts = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
]

const md5K = new Uint32Array(64)
for (let i = 0; i < 64; i++) {
  md5K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0
}

/** Standard RFC 1321 MD5 hex digest for exact booru file lookup. */
export function md5Bytes(input: Uint8Array): string {
  const bitLen = input.length * 8
  const paddedLen = (((input.length + 8) >>> 6) + 1) << 6
  const padded = new Uint8Array(paddedLen)
  padded.set(input)
  padded[input.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(paddedLen - 8, bitLen >>> 0, true)
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true)

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476

  const words = new Uint32Array(16)
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4, true)
    let a = a0
    let b = b0
    let c = c0
    let d = d0
    for (let i = 0; i < 64; i++) {
      let f = 0
      let g = 0
      if (i < 16) {
        f = (b & c) | (~b & d)
        g = i
      } else if (i < 32) {
        f = (d & b) | (~d & c)
        g = (5 * i + 1) & 15
      } else if (i < 48) {
        f = b ^ c ^ d
        g = (3 * i + 5) & 15
      } else {
        f = c ^ (b | ~d)
        g = (7 * i) & 15
      }
      const sum = (a + f + md5K[i] + words[g]) >>> 0
      const s = md5Shifts[i]
      const rot = ((sum << s) | (sum >>> (32 - s))) >>> 0
      a = d
      d = c
      c = b
      b = (b + rot) >>> 0
    }
    a0 = (a0 + a) >>> 0
    b0 = (b0 + b) >>> 0
    c0 = (c0 + c) >>> 0
    d0 = (d0 + d) >>> 0
  }

  const out = new Uint8Array(16)
  const outView = new DataView(out.buffer)
  outView.setUint32(0, a0, true)
  outView.setUint32(4, b0, true)
  outView.setUint32(8, c0, true)
  outView.setUint32(12, d0, true)
  return Array.from(out, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export const SUPPORTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const
export const SUPPORTED_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif'

const supportedExtRe = /\.(jpe?g|png|webp|gif)$/i

/** Sniff JPEG, PNG, WebP, or GIF magic bytes — matches server/reverse_search.go. */
export function detectSupportedImageType(bytes: Uint8Array): (typeof SUPPORTED_IMAGE_TYPES)[number] | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp'
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61
  ) {
    return 'image/gif'
  }
  return undefined
}

export function isSupportedImageFile(file: { type?: string; name?: string }): boolean {
  const type = (file.type || '').toLowerCase()
  if (type) return (SUPPORTED_IMAGE_TYPES as readonly string[]).includes(type)
  return Boolean(file.name && supportedExtRe.test(file.name))
}

export interface PreparedSearchImage {
  md5: string
  uploadBlob: Blob
  previewUrl: string
  width: number
  height: number
  originalSize: number
  name: string
}

const maxEdge = 1000
const jpegQuality = 0.85

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode this image.'))
    img.src = url
  })
}

export async function prepareSearchImage(file: Blob): Promise<PreparedSearchImage> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!bytes.length) throw new Error('The image file is empty.')
  if (!detectSupportedImageType(bytes)) {
    throw new Error('Only JPEG, PNG, WebP, and GIF images are supported.')
  }
  const md5 = md5Bytes(bytes)
  const previewUrl = URL.createObjectURL(file)
  const name = file instanceof File && file.name ? file.name : 'Clipboard image'

  try {
    let source: ImageBitmap | HTMLImageElement
    let width: number
    let height: number
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file)
        source = bitmap
        width = bitmap.width
        height = bitmap.height
      } catch {
        const img = await loadImageElement(previewUrl)
        source = img
        width = img.naturalWidth
        height = img.naturalHeight
      }
    } else {
      const img = await loadImageElement(previewUrl)
      source = img
      width = img.naturalWidth
      height = img.naturalHeight
    }

    const scale = Math.min(1, maxEdge / Math.max(width, height, 1))
    const targetW = Math.max(1, Math.round(width * scale))
    const targetH = Math.max(1, Math.round(height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    let uploadBlob: Blob = file
    if (ctx) {
      // Fill transparent PNG/WebP backgrounds with neutral white before JPEG encoding.
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, targetW, targetH)
      ctx.drawImage(source, 0, 0, targetW, targetH)
      const encoded = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', jpegQuality))
      if (encoded && encoded.size > 0) uploadBlob = encoded
    }
    if ('close' in source && typeof source.close === 'function') source.close()

    return { md5, uploadBlob, previewUrl, width, height, originalSize: bytes.length, name }
  } catch (reason) {
    URL.revokeObjectURL(previewUrl)
    throw reason
  }
}
