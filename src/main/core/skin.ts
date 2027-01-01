import { inflateSync } from 'node:zlib'
import { t } from '../../shared/i18n.ts'

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const MAX_BYTES = 200_000

interface Png { width: number; height: number; alphaAt(x: number, y: number): number }

const paeth = (a: number, b: number, c: number): number => {
  const pa = Math.abs(b - c)
  const pb = Math.abs(a - c)
  const pc = Math.abs(a + b - 2 * c)
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
}

/** Liest gerade so viel von einem PNG, wie für Skins nötig ist: Größe und Deckkraft einzelner Punkte. */
export function readPng(data: Uint8Array): Png {
  const file = Buffer.from(data)
  if (file.length < 45 || !file.subarray(0, 8).equals(SIGNATURE)) throw new Error(t('Das ist keine PNG-Datei.'))
  const width = file.readUInt32BE(16)
  const height = file.readUInt32BE(20)
  const [depth, color, , , interlace] = file.subarray(24, 29) as unknown as number[]
  const parts: Buffer[] = []
  let transparency = Buffer.alloc(0)
  for (let at = 8; at + 12 <= file.length; ) {
    const length = file.readUInt32BE(at)
    const type = file.toString('latin1', at + 4, at + 8)
    const body = file.subarray(at + 8, at + 8 + length)
    if (type === 'IDAT') parts.push(body)
    if (type === 'tRNS') transparency = Buffer.from(body)
    at += 12 + length
  }
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[color!]
  // Andere Formate kommen bei Skins kaum vor. Dann gilt alles als deckend.
  if (!channels || depth! > 8 || interlace || width > 128 || height > 128) return { width, height, alphaAt: () => 255 }
  const step = Math.max(1, (channels * depth!) >> 3)
  const row = Math.ceil((width * channels * depth!) / 8)
  const raw = inflateSync(Buffer.concat(parts), { maxOutputLength: (row + 1) * height })
  const pixels = Buffer.alloc(row * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)]
    for (let x = 0; x < row; x++) {
      const left = x >= step ? pixels[y * row + x - step]! : 0
      const up = y ? pixels[(y - 1) * row + x]! : 0
      const corner = y && x >= step ? pixels[(y - 1) * row + x - step]! : 0
      const add = filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : filter === 4 ? paeth(left, up, corner) : 0
      pixels[y * row + x] = raw[y * (row + 1) + 1 + x]! + add
    }
  }
  return {
    width,
    height,
    alphaAt: (x, y) => {
      if (color === 6) return pixels[y * row + x * 4 + 3]!
      if (color === 4) return pixels[y * row + x * 2 + 1]!
      if (color !== 3) return 255
      const index = (pixels[y * row + ((x * depth!) >> 3)]! >> (8 - depth! - ((x * depth!) & 7))) & ((1 << depth!) - 1)
      return transparency[index] ?? 255
    }
  }
}

/** Prüft eine Skin-Datei. slim: Die Arme sind nur drei Punkte breit, der Rest der Fläche ist dann leer. */
export function inspectSkin(data: Uint8Array): { slim: boolean } {
  if (data.length > MAX_BYTES) throw new Error(t('Die Datei ist zu groß für einen Skin.'))
  const png = readPng(data)
  if (png.width !== 64 || (png.height !== 64 && png.height !== 32)) throw new Error(t('Ein Skin ist 64×64 Pixel groß, dieses Bild hat {0}×{1}.', png.width, png.height))
  return { slim: png.height === 64 && png.alphaAt(54, 24) === 0 && png.alphaAt(55, 30) === 0 }
}
