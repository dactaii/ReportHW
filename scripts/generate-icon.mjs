import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(__dirname, '..')
const buildDir = resolve(rootDir, 'build')
const rendererAssetsDir = resolve(rootDir, 'src', 'renderer', 'src', 'assets')

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function verifyPng(filePath, minDimension = 0) {
  if (!existsSync(filePath)) {
    throw new Error(`Missing required PNG brand asset: ${filePath}`)
  }
  const buf = readFileSync(filePath)
  if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error(`Invalid PNG header in brand asset: ${filePath}`)
  }
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  if (width < minDimension || height < minDimension) {
    throw new Error(
      `PNG asset ${filePath} is ${width}x${height}; expected at least ${minDimension}x${minDimension}`
    )
  }
  return { buf, width, height }
}

function verifyIco(filePath, minFrames = 4) {
  if (!existsSync(filePath)) {
    throw new Error(`Missing required ICO brand asset: ${filePath}`)
  }
  const buf = readFileSync(filePath)
  if (buf.length < 22) {
    throw new Error(`Invalid ICO file (too small): ${filePath}`)
  }
  const reserved = buf.readUInt16LE(0)
  const type = buf.readUInt16LE(2)
  const count = buf.readUInt16LE(4)
  if (reserved !== 0 || type !== 1 || count < minFrames) {
    throw new Error(
      `Invalid ICO header in ${filePath} (reserved=${reserved}, type=${type}, count=${count})`
    )
  }
  return { count, size: buf.length }
}

function syncAsset(srcPath, destPath) {
  const srcBuf = readFileSync(srcPath)
  if (existsSync(destPath)) {
    const destBuf = readFileSync(destPath)
    if (destBuf.equals(srcBuf)) {
      return false
    }
  }
  copyFileSync(srcPath, destPath)
  return true
}

const iconPngBuild = resolve(buildDir, 'icon.png')
const transparentPngBuild = resolve(buildDir, 'hw-logo-transparent.png')
const iconIcoBuild = resolve(buildDir, 'icon.ico')

const pngInfo = verifyPng(iconPngBuild, 256)
const transparentInfo = verifyPng(transparentPngBuild, 128)
const icoInfo = verifyIco(iconIcoBuild, 4)

mkdirSync(rendererAssetsDir, { recursive: true })
const syncedIcon = syncAsset(iconPngBuild, resolve(rendererAssetsDir, 'icon.png'))
const syncedTransparent = syncAsset(
  transparentPngBuild,
  resolve(rendererAssetsDir, 'hw-logo-transparent.png')
)

console.log(
  `[icon] Verified official Happy Warriors assets: icon.png (${pngInfo.width}x${pngInfo.height}), hw-logo-transparent.png (${transparentInfo.width}x${transparentInfo.height}), icon.ico (${icoInfo.count} frames, ${icoInfo.size} bytes)`
)
if (syncedIcon || syncedTransparent) {
  console.log('[icon] Synced brand PNG assets into src/renderer/src/assets/')
}
