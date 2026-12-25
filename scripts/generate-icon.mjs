// Erzeugt build/icon.png aus dem Logo in src/shared/brand.ts. Aufruf: npm run icon
import sharp from 'sharp'
import { logoSvg } from '../src/shared/brand.ts'

const mark = await sharp(Buffer.from(logoSvg()), { density: 1000 }).resize(330, 330).png().toBuffer()
const tile = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" rx="116" fill="#111726"/></svg>')
await sharp(tile).composite([{ input: mark }]).png().toFile('build/icon.png')
