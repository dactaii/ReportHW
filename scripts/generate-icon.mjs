import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const __dirname = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(__dirname, '..')
const buildDir = resolve(rootDir, 'build')

function crc32(buf) {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii')
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

function createIconPng(size = 256) {
  // Render a crisp dark-slate rounded badge with an emerald/white "HW" emblem
  const raw = Buffer.alloc(size * (size * 4 + 1))
  const pad = Math.round(size * 0.08)
  const radius = Math.round(size * 0.22)

  // Simple bitmap glyphs for "H" and "W" on a 13x7 grid
  const glyph = [
    '1001010001001',
    '1001010001001',
    '1001010101001',
    '1111010101001',
    '1001010101001',
    '1001011011001',
    '1001010001001'
  ]
  const gw = glyph[0].length
  const gh = glyph.length
  const scale = Math.max(1, Math.floor((size * 0.56) / gw))
  const gx0 = Math.floor((size - gw * scale) / 2)
  const gy0 = Math.floor((size - gh * scale) / 2)

  for (let y = 0; y < size; y++) {
    const rowOffset = y * (size * 4 + 1)
    raw[rowOffset] = 0 // filter: None
    for (let x = 0; x < size; x++) {
      const px = rowOffset + 1 + x * 4

      // Rounded rect SDF check
      const minX = pad + radius
      const maxX = size - 1 - pad - radius
      const minY = pad + radius
      const maxY = size - 1 - pad - radius
      const dx = x < minX ? minX - x : x > maxX ? x - maxX : 0
      const dy = y < minY ? minY - y : y > maxY ? y - maxY : 0
      const inside =
        x >= pad &&
        x <= size - 1 - pad &&
        y >= pad &&
        y <= size - 1 - pad &&
        dx * dx + dy * dy <= radius * radius

      if (!inside) {
        raw[px] = 0
        raw[px + 1] = 0
        raw[px + 2] = 0
        raw[px + 3] = 0
        continue
      }

      // Base badge color: deep slate (#111827) with subtle top emerald accent bar
      let r = 17
      let g = 24
      let b = 39

      if (y < pad + Math.max(4, Math.round(size * 0.08))) {
        r = 16
        g = 185
        b = 129
      }

      // Glyph pixel check
      const gx = Math.floor((x - gx0) / scale)
      const gy = Math.floor((y - gy0) / scale)
      if (gx >= 0 && gx < gw && gy >= 0 && gy < gh && glyph[gy][gx] === '1') {
        r = 248
        g = 250
        b = 252
      }

      raw[px] = r
      raw[px + 1] = g
      raw[px + 2] = b
      raw[px + 3] = 255
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const idat = deflateSync(raw, { level: 9 })
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

function createIcoFromPngs(entries) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // ICO type
  header.writeUInt16LE(entries.length, 4)

  const dirEntries = []
  let offset = 6 + entries.length * 16

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(16)
    dir[0] = size >= 256 ? 0 : size
    dir[1] = size >= 256 ? 0 : size
    dir[2] = 0
    dir[3] = 0
    dir.writeUInt16LE(1, 4) // color planes
    dir.writeUInt16LE(32, 6) // bpp
    dir.writeUInt32LE(png.length, 8)
    dir.writeUInt32LE(offset, 12)
    dirEntries.push(dir)
    offset += png.length
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)])
}

mkdirSync(buildDir, { recursive: true })
const png256 = createIconPng(256)
const png64 = createIconPng(64)
const png32 = createIconPng(32)
const png16 = createIconPng(16)
const ico = createIcoFromPngs([
  { size: 256, png: png256 },
  { size: 64, png: png64 },
  { size: 32, png: png32 },
  { size: 16, png: png16 }
])

writeFileSync(resolve(buildDir, 'icon.png'), png256)
writeFileSync(resolve(buildDir, 'icon.ico'), ico)
console.log('[icon] Generated build/icon.png and build/icon.ico')
