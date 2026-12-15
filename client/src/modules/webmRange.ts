// Finds the VP9 key frames of a WebM and clears the colour-range bit in their
// headers, so a full-range clip reads as limited range. See directives/ugoira.ts
// for why. Only the bit changes; the picture data stays as it is.

/** Reads an EBML variable-length integer: its value and its length in bytes. */
function vint(bytes: Uint8Array, at: number, keepMarker = false): [number, number] {
  const first = bytes[at]
  if (first === undefined || first === 0) return [-1, 1]
  let length = 1
  let mask = 0x80
  while (!(first & mask)) { length++; mask >>= 1 }
  let value = keepMarker ? first : first & (mask - 1)
  for (let index = 1; index < length; index++) value = value * 256 + (bytes[at + index] ?? 0)
  // All ones means "unknown size": the element runs to its parent's end.
  const unknown = !keepMarker && value === 2 ** (7 * length) - 1
  return [unknown ? Infinity : value, length]
}

const SEGMENT = 0x18538067
const CLUSTER = 0x1f43b675
const BLOCK_GROUP = 0xa0
const SIMPLE_BLOCK = 0xa3
const BLOCK = 0xa1

/**
 * Clears the colour-range bit in the header of a VP9 key frame starting at
 * `at`. Returns whether it was set.
 */
function limitRange(bytes: Uint8Array, at: number, end: number) {
  let bit = 0
  const read = (count: number) => {
    let value = 0
    for (let index = 0; index < count; index++, bit++) {
      const byte = bytes[at + (bit >> 3)]
      if (byte === undefined || at + (bit >> 3) >= end) throw new RangeError('short frame')
      value = (value << 1) | ((byte >> (7 - (bit & 7))) & 1)
    }
    return value
  }
  try {
    if (read(2) !== 2) return false
    const profile = read(1) | (read(1) << 1)
    if (profile === 3) read(1)
    if (read(1)) return false // show_existing_frame
    if (read(1) !== 0) return false // not a key frame
    read(2) // show_frame, error_resilient_mode
    if (read(24) !== 0x498342) return false
    if (profile >= 2) read(1) // ten or twelve bit
    if (read(3) === 7) return false // sRGB, always full range
    const position = at + (bit >> 3)
    const flag = 0x80 >> (bit & 7)
    if (!(bytes[position]! & flag)) return false
    bytes[position]! &= ~flag
    return true
  } catch {
    return false
  }
}

/** Marks every VP9 key frame of a WebM as limited range. Returns whether any was full range. */
export function limitWebmRange(bytes: Uint8Array) {
  let changed = false
  const walk = (start: number, end: number) => {
    let at = start
    while (at < end) {
      const [id, idLength] = vint(bytes, at, true)
      const [size, sizeLength] = vint(bytes, at + idLength)
      if (id < 0 || size < 0) return
      const body = at + idLength + sizeLength
      const bodyEnd = Math.min(end, body + size)
      if (id === SEGMENT || id === CLUSTER || id === BLOCK_GROUP) walk(body, bodyEnd)
      else if (id === SIMPLE_BLOCK || id === BLOCK) {
        const [, trackLength] = vint(bytes, body)
        const flags = bytes[body + trackLength + 2] ?? 0
        // Laced blocks hold several frames; WebM video never uses them.
        if (!(flags & 0x06) && limitRange(bytes, body + trackLength + 3, bodyEnd)) changed = true
      }
      at = bodyEnd
    }
  }
  walk(0, bytes.length)
  return changed
}
