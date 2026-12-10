import { inflateSync } from 'fflate'

// A small zip reader that works on a file without loading it whole: it reads the table of contents at
// the end and then each entry by its position. That keeps memory flat however large the backup is.

export interface ZipEntry {
  name: string
  /** 0 = stored as is, 8 = deflated. */
  method: number
  compressedSize: number
  /** The size after unpacking, as the file declares it. */
  size: number
  headerOffset: number
}

export type ZipDirectory = { ok: true; entries: ZipEntry[] } | { ok: false; reason: 'not-zip' | 'truncated' }

const LOCAL_SIG = 0x04034b50
const CENTRAL_SIG = 0x02014b50
const END_SIG = 0x06054b50
const END_MIN = 22
const END_MAX = END_MIN + 0xffff

export async function blobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer())
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

export async function readZipDirectory(file: Blob): Promise<ZipDirectory> {
  const head = view(await blobBytes(file.slice(0, 4)))
  const looksLikeZip = head.byteLength === 4 && head.getUint32(0, true) === LOCAL_SIG

  const tailStart = Math.max(0, file.size - END_MAX)
  const tail = await blobBytes(file.slice(tailStart))
  const tailView = view(tail)
  let end = -1
  for (let i = tail.length - END_MIN; i >= 0; i--) {
    if (tailView.getUint32(i, true) === END_SIG) {
      end = i
      break
    }
  }
  if (end < 0) return { ok: false, reason: looksLikeZip ? 'truncated' : 'not-zip' }

  const count = tailView.getUint16(end + 10, true)
  const size = tailView.getUint32(end + 12, true)
  const offset = tailView.getUint32(end + 16, true)
  if (offset + size > file.size) return { ok: false, reason: 'truncated' }

  const central = await blobBytes(file.slice(offset, offset + size))
  const cv = view(central)
  const decoder = new TextDecoder()
  const entries: ZipEntry[] = []
  let p = 0
  for (let i = 0; i < count; i++) {
    if (p + 46 > central.length || cv.getUint32(p, true) !== CENTRAL_SIG) return { ok: false, reason: 'truncated' }
    const nameLength = cv.getUint16(p + 28, true)
    const extraLength = cv.getUint16(p + 30, true)
    const commentLength = cv.getUint16(p + 32, true)
    entries.push({
      name: decoder.decode(central.subarray(p + 46, p + 46 + nameLength)),
      method: cv.getUint16(p + 10, true),
      compressedSize: cv.getUint32(p + 20, true),
      size: cv.getUint32(p + 24, true),
      headerOffset: cv.getUint32(p + 42, true),
    })
    p += 46 + nameLength + extraLength + commentLength
  }
  return { ok: true, entries }
}

/**
 * The contents of one entry. Throws when the entry does not fit the file, uses an unknown compression or
 * is larger than `maxSize`. An entry never unpacks to more than the size it declares, so a small file
 * cannot blow up in memory.
 */
export async function readZipEntry(file: Blob, entry: ZipEntry, maxSize = Infinity): Promise<Uint8Array<ArrayBuffer>> {
  if (entry.size > maxSize || entry.compressedSize > maxSize) throw new Error('zip-entry-too-large')
  const header = view(await blobBytes(file.slice(entry.headerOffset, entry.headerOffset + 30)))
  if (header.byteLength < 30 || header.getUint32(0, true) !== LOCAL_SIG) throw new Error('zip-entry')
  const start = entry.headerOffset + 30 + header.getUint16(26, true) + header.getUint16(28, true)
  const stop = start + entry.compressedSize
  if (stop > file.size) throw new Error('zip-entry')
  const raw = await blobBytes(file.slice(start, stop))
  if (entry.method === 0) {
    if (raw.length !== entry.size) throw new Error('zip-entry')
    return new Uint8Array(raw)
  }
  if (entry.method === 8) {
    const unpacked = inflateSync(raw, { out: new Uint8Array(entry.size) })
    if (unpacked.length !== entry.size) throw new Error('zip-entry')
    return new Uint8Array(unpacked)
  }
  throw new Error('zip-entry')
}
