// Rendert die mitgelieferten Hintergrundbilder: eine kleine Voxel-Landschaft per Raycasting.
// Eigene Bilder statt Mojang-Screenshots, damit der Launcher frei weitergegeben werden kann.
// Aufruf: node scripts/generate-art.mjs [szene]
import { mkdirSync } from 'node:fs'
import { Worker, isMainThread, workerData } from 'node:worker_threads'
import sharp from 'sharp'

const OUT = new URL('../src/renderer/src/assets/art/', import.meta.url)
const W = 1600
const H = 900
const SS = 2 // Kantenglättung: 2×2 Strahlen pro Pixel
const SIZE = 512
const MAX_Y = 110

const SCENES = {
  dawn: {
    seed: 11, sea: 22, amp: 74, freq: 0.0085, cam: [256, 62, 30], yaw: 0.18, pitch: -0.09, sun: [0.55, 0.2, 0.8],
    skyTop: [58, 88, 150], skyLow: [255, 176, 120], light: [1.25, 0.95, 0.72], ambient: [0.36, 0.42, 0.6], fog: 0.0042,
    ground: 'grass', trees: 0.012, snowline: 62
  },
  coast: {
    seed: 29, sea: 24, amp: 70, freq: 0.0095, cam: [240, 52, 20], yaw: 0.1, pitch: -0.12, sun: [-0.5, 0.55, 0.45],
    skyTop: [40, 112, 190], skyLow: [168, 214, 236], light: [1.15, 1.08, 0.95], ambient: [0.42, 0.5, 0.62], fog: 0.0034,
    ground: 'grass', trees: 0.008, snowline: 999
  },
  frost: {
    seed: 37, sea: 20, amp: 66, freq: 0.009, cam: [250, 58, 24], yaw: 0.1, pitch: -0.08, sun: [-0.45, 0.5, 0.75],
    skyTop: [8, 13, 34], skyLow: [46, 74, 122], light: [0.42, 0.52, 0.8], ambient: [0.16, 0.21, 0.36], fog: 0.0046,
    ground: 'snow', trees: 0.012, snowline: 0, stars: true, aurora: true
  },
  forest: {
    seed: 58, sea: 14, amp: 40, freq: 0.01, cam: [256, 50, 24], yaw: -0.1, pitch: -0.12, sun: [0.65, 0.42, 0.5],
    skyTop: [70, 120, 130], skyLow: [206, 222, 178], light: [1.1, 1.02, 0.7], ambient: [0.3, 0.42, 0.38], fog: 0.0062,
    ground: 'grass', trees: 0.036, snowline: 999
  },
  ember: {
    seed: 71, sea: 24, amp: 72, freq: 0.011, cam: [256, 60, 24], yaw: 0.05, pitch: -0.13, sun: [0.2, 0.7, 0.4],
    skyTop: [34, 8, 14], skyLow: [150, 42, 22], light: [0.75, 0.4, 0.32], ambient: [0.36, 0.17, 0.16], fog: 0.0066,
    ground: 'ember', trees: 0, snowline: 999
  },
  mesa: {
    seed: 94, sea: 12, amp: 70, freq: 0.008, cam: [256, 60, 24], yaw: -0.2, pitch: -0.09, sun: [0.7, 0.3, 0.45],
    skyTop: [92, 84, 150], skyLow: [255, 190, 140], light: [1.25, 0.92, 0.7], ambient: [0.4, 0.36, 0.5], fog: 0.0042,
    ground: 'mesa', trees: 0, snowline: 999
  }
}

const [AIR, GRASS, DIRT, STONE, SAND, SNOW, LOG, LEAF, WATER, LAVA, ROCK, CLAY] = Array(12).keys()
const COLORS = {
  [GRASS]: [104, 158, 66], [DIRT]: [124, 88, 60], [STONE]: [126, 128, 132], [SAND]: [218, 204, 156], [SNOW]: [236, 243, 250],
  [LOG]: [92, 68, 44], [LEAF]: [62, 112, 48], [WATER]: [42, 98, 168], [LAVA]: [255, 134, 32], [ROCK]: [112, 44, 44], [CLAY]: [186, 96, 54]
}
const BANDS = [[186, 96, 54], [206, 128, 74], [160, 72, 48], [222, 176, 134], [140, 66, 52]]

const hash = (x, y, z = 0) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const mix = (a, b, t) => a + (b - a) * t
const smooth = (t) => t * t * (3 - 2 * t)
const clamp = (v) => Math.min(1, Math.max(0, v))

function noise(x, z, seed) {
  const xi = Math.floor(x), zi = Math.floor(z), u = smooth(x - xi), v = smooth(z - zi)
  return mix(mix(hash(xi, zi, seed), hash(xi + 1, zi, seed), u), mix(hash(xi, zi + 1, seed), hash(xi + 1, zi + 1, seed), u), v)
}
function fbm(x, z, seed) {
  let sum = 0, amp = 0.5
  for (let o = 0; o < 5; o++, x *= 2.03, z *= 2.03, amp *= 0.5) sum += amp * noise(x, z, seed + o)
  return sum
}

function buildWorld(s) {
  const blocks = new Uint8Array(SIZE * SIZE * MAX_Y)
  const at = (x, y, z) => (y * SIZE + z) * SIZE + x
  const set = (x, y, z, b) => { if (x >= 0 && z >= 0 && x < SIZE && z < SIZE && y < MAX_Y && !blocks[at(x, y, z)]) blocks[at(x, y, z)] = b }
  const height = (x, z) => {
    const ridge = 1 - Math.abs(2 * fbm(x * s.freq, z * s.freq, s.seed) - 1)
    let h = Math.pow(clamp(fbm(x * s.freq * 0.7, z * s.freq * 0.7, s.seed + 50) * 1.25), 1.9) * (0.45 + 0.55 * ridge)
    if (s.ground === 'mesa') h = mix(h, Math.round(h * 5) / 5, 0.85)
    // Vor der Kamera ein Tal, nach hinten höhere Berge.
    const valley = clamp((z - s.cam[2]) / 330)
    return Math.min(MAX_Y - 12, Math.floor(6 + s.amp * h * (0.55 + 1.15 * valley)))
  }
  for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
    const h = height(x, z)
    const steep = Math.max(Math.abs(height(x + 1, z) - h), Math.abs(height(x, z + 1) - h)) > 2
    for (let y = 0; y <= h; y++) {
      let b = STONE
      if (s.ground === 'ember') b = ROCK
      else if (s.ground === 'mesa') b = CLAY
      else if (h <= s.sea + 1) b = SAND
      else if (y === h && !steep) b = s.ground === 'snow' || h > s.snowline + hash(x, z, 3) * 8 ? SNOW : GRASS
      else if (y > h - 3 && !steep) b = DIRT
      blocks[at(x, y, z)] = b
    }
    for (let y = h + 1; y <= s.sea; y++) blocks[at(x, y, z)] = s.ground === 'ember' ? LAVA : WATER
    const nearCam = Math.hypot(x - s.cam[0], z - s.cam[2]) < 16
    if (hash(x, z, s.seed) < s.trees && h > s.sea + 1 && !steep && !nearCam && h < s.snowline + 30) {
      const t = 5 + Math.floor(hash(x, z, 9) * 4)
      for (let y = 1; y <= t; y++) set(x, h + y, z, LOG)
      for (let y = 2; y <= t + 2; y++) {
        const r = s.ground === 'snow' ? Math.max(0, Math.ceil((t + 2 - y) / 2)) : y > t ? 1 : 2
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) + Math.abs(dz) <= r * 1.5) set(x + dx, h + y, z + dz, LEAF)
        }
      }
    }
  }
  return blocks
}

function render(name) {
  const s = SCENES[name]
  const world = buildWorld(s)
  const get = (x, y, z) => (y < 0 ? STONE : x < 0 || z < 0 || x >= SIZE || z >= SIZE || y >= MAX_Y ? AIR : world[(y * SIZE + z) * SIZE + x])
  const len = Math.hypot(...s.sun)
  const sun = s.sun.map((v) => v / len)
  const hit = { b: AIR, x: 0, y: 0, z: 0, axis: 0, step: 0, t: 0 }

  // Schrittweise von Blockgrenze zu Blockgrenze (Amanatides & Woo)
  function cast(ox, oy, oz, dx, dy, dz, max) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz)
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz)
    const ix = Math.abs(1 / dx), iy = Math.abs(1 / dy), iz = Math.abs(1 / dz)
    let tx = (sx > 0 ? x + 1 - ox : ox - x) * ix, ty = (sy > 0 ? y + 1 - oy : oy - y) * iy, tz = (sz > 0 ? z + 1 - oz : oz - z) * iz
    for (let t = 0; t < max;) {
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += ix; hit.axis = 0; hit.step = sx }
      else if (ty < tz) { y += sy; t = ty; ty += iy; hit.axis = 1; hit.step = sy }
      else { z += sz; t = tz; tz += iz; hit.axis = 2; hit.step = sz }
      if ((y >= MAX_Y && sy >= 0) || z >= SIZE || z < 0 || x < 0 || x >= SIZE) return false
      const b = get(x, y, z)
      if (b) { hit.b = b; hit.x = x; hit.y = y; hit.z = z; hit.t = t; return true }
    }
    return false
  }

  function sky(dx, dy, dz) {
    const t = Math.pow(clamp(dy * 1.9 + 0.06), 0.6)
    const c = [0, 1, 2].map((i) => mix(s.skyLow[i], s.skyTop[i], t))
    const d = Math.max(0, dx * sun[0] + dy * sun[1] + dz * sun[2])
    const glow = Math.pow(d, 10) * 0.45 + (s.ground === 'ember' ? 0 : Math.pow(d, 900) * 1.6)
    for (let i = 0; i < 3; i++) c[i] += 255 * glow * s.light[i]
    if (s.stars && dy > 0.02) {
      const px = Math.floor((dx / dz) * 420), py = Math.floor((dy / dz) * 420)
      const h = hash(px, py, 5)
      if (h > 0.9965) for (let i = 0; i < 3; i++) c[i] += 170 * (h - 0.9965) * 285 * clamp(dy * 5)
    }
    if (s.aurora) {
      const u = dx / dz
      for (const [off, tint] of [[0.3, [50, 220, 160]], [0.43, [90, 130, 230]]]) {
        const wave = off + 0.07 * Math.sin(u * 4 + off * 20) + 0.05 * noise(u * 5, 1, 88)
        const v = dy / dz - wave
        const band = v > 0 ? Math.exp(-v * 9) : Math.exp(v * 60)
        const rays = 0.4 + 0.6 * noise(u * 38, 3, 90)
        for (let i = 0; i < 3; i++) c[i] += tint[i] * band * rays * 0.42
      }
    }
    return c
  }

  const ao = [0, 0]
  function shade(ox, oy, oz, dx, dy, dz, depth) {
    if (!cast(ox, oy, oz, dx, dy, dz, 460)) return sky(dx, dy, dz)
    const { b, x, y, z, axis, step, t } = hit
    const px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t
    const n = [0, 0, 0]
    n[axis] = -step
    // Textur: 16×16 Pixel pro Block wie im Spiel, in der Ferne ausgeblendet
    const [u, v] = axis === 0 ? [pz, py] : axis === 1 ? [px, pz] : [px, py]
    const fu = u - Math.floor(u), fv = v - Math.floor(v)
    const grain = (hash(Math.floor(u * 16), Math.floor(v * 16), x * 7 + y * 13 + z) - 0.5) * 0.24 * Math.exp(-t * 0.016)
    let base = COLORS[b]
    if (b === GRASS && axis !== 1 && fv < 0.72 + hash(Math.floor(u * 16), y, z + x) * 0.16) base = COLORS[DIRT]
    if (b === CLAY) base = BANDS[Math.floor(hash(y >> 1, 4, s.seed) * BANDS.length)]
    if (b === LEAF && s.ground === 'snow') base = axis === 1 ? COLORS[SNOW] : [44, 72, 62]
    const vary = 1 + grain + (hash(x, y, z) - 0.5) * 0.1

    let color
    if (b === LAVA) {
      const pulse = 0.75 + 0.6 * noise(px * 0.5, pz * 0.5, 7)
      color = base.map((c, i) => c * pulse * (i === 1 ? 0.8 : 1.1))
    } else {
      // Weiche Ecken-Verschattung aus den Nachbarblöcken der getroffenen Fläche
      const nx = x + n[0], ny = y + n[1], nz = z + n[2]
      const [a1, a2] = axis === 0 ? [2, 1] : axis === 1 ? [0, 2] : [0, 1]
      let shadeAo = 1
      ao[0] = fu; ao[1] = fv
      for (const [k, ax] of [[0, a1], [1, a2]]) for (const side of [-1, 1]) {
        const o = [nx, ny, nz]
        o[ax] += side
        const near = side < 0 ? 1 - ao[k] : ao[k]
        if (get(o[0], o[1], o[2]) % WATER) shadeAo -= 0.34 * Math.pow(near, 2)
      }
      const lambert = Math.max(0, n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2])
      let lit = lambert * 0.95 + 0.08
      if (lambert > 0 && cast(px + n[0] * 1e-3, py + n[1] * 1e-3, pz + n[2] * 1e-3, sun[0] + 1e-9, sun[1], sun[2], 130) && hit.b !== WATER) lit = 0
      const up = 0.72 + 0.28 * n[1]
      const lavaGlow = s.ground === 'ember' ? Math.exp(-Math.max(0, py - s.sea) * 0.12) * 1.1 : 0
      color = base.map((c, i) => c * vary * shadeAo * (s.light[i] * lit + s.ambient[i] * up + lavaGlow * [1, 0.36, 0.1][i]))
    }
    if (b === WATER && axis === 1 && depth === 0) {
      const ripple = (noise(px * 1.3, pz * 0.7, 17) - 0.5) * 0.05
      const r = shade(px, py + 1e-3, pz, dx + ripple, Math.max(0.01, -dy), dz, 1)
      const fresnel = 0.2 + 0.7 * Math.pow(1 - Math.abs(dy), 5)
      color = color.map((c, i) => mix(c, r[i], fresnel))
    }
    const haze = 1 - Math.exp(-Math.pow(t * s.fog, 1.5))
    const far = sky(dx, Math.max(dy, 0.01), dz)
    return color.map((c, i) => mix(c, far[i], haze))
  }

  const [cx, , cz] = s.cam
  let ground = 0
  for (let y = 0; y < MAX_Y; y++) if (get(cx, y, cz)) ground = y
  const cy = Math.max(s.cam[1], ground + 6)
  const out = Buffer.alloc(W * H * 3)
  const cosP = Math.cos(s.pitch), sinP = Math.sin(s.pitch), cosY = Math.cos(s.yaw), sinY = Math.sin(s.yaw)
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    let r = 0, g = 0, b = 0
    for (let k = 0; k < SS * SS; k++) {
      const vx = (((px + ((k % SS) + 0.5) / SS) / W) * 2 - 1) * 0.86
      const vy = (1 - ((py + (Math.floor(k / SS) + 0.5) / SS) / H) * 2) * 0.86 * (H / W)
      const y1 = vy * cosP + sinP, z1 = cosP - vy * sinP
      const x2 = vx * cosY + z1 * sinY, z2 = z1 * cosY - vx * sinY
      const l = Math.hypot(x2, y1, z2)
      const c = shade(cx + 0.5, cy + 0.5, cz + 0.5, x2 / l + 1e-9, y1 / l + 1e-9, z2 / l + 1e-9, 0)
      r += Math.min(255, c[0]); g += Math.min(255, c[1]); b += Math.min(255, c[2])
    }
    const i = (py * W + px) * 3, m = SS * SS
    out[i] = r / m; out[i + 1] = g / m; out[i + 2] = b / m
  }
  return sharp(out, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 84 }).toFile(new URL(`${name}.webp`, OUT).pathname.replace(/^\/(\w:)/, '$1'))
}

if (isMainThread) {
  mkdirSync(OUT, { recursive: true })
  const names = process.argv[2] ? [process.argv[2]] : Object.keys(SCENES)
  await Promise.all(names.map((name) => new Promise((resolve, reject) => {
    new Worker(new URL(import.meta.url), { workerData: name }).once('error', reject).once('exit', (code) => {
      console.log(code ? `${name}: Fehler` : `${name}: fertig`)
      resolve()
    })
  })))
} else {
  await render(workerData)
}
