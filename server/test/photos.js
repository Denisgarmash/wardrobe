// Pictures for tests: real headers with a size in them, padded to the length asked for.

/** A JPEG of `width` by `height` by its header, `size` bytes long. */
export function jpeg(size = 64, width = 640, height = 480) {
  const bytes = Buffer.alloc(Math.max(size, 21), 7)
  bytes.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08], 0)
  bytes.writeUInt16BE(height, 7)
  bytes.writeUInt16BE(width, 9)
  return bytes
}

/** The start of a PNG that says it is `width` by `height`. */
export function png(width = 640, height = 480) {
  const bytes = Buffer.alloc(64)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  bytes.writeUInt32BE(13, 8)
  bytes.write('IHDR', 12, 'latin1')
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}

/** The start of a lossy WebP that says it is `width` by `height`. */
export function webp(width = 640, height = 480) {
  const bytes = Buffer.alloc(40)
  bytes.write('RIFF', 0, 'latin1')
  bytes.write('WEBPVP8 ', 8, 'latin1')
  bytes.set([0x9d, 0x01, 0x2a], 23)
  bytes.writeUInt16LE(width, 26)
  bytes.writeUInt16LE(height, 28)
  return bytes
}
