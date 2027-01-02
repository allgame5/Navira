import { boxes, buildMesh, CAPE, JOINTS, LIMBS } from './model.ts'
import { emoteLength, emptyPose, follow, poseFor, type Emote, type Motion, type Pose } from './poses.ts'

const VERTEX = `
attribute vec3 position; attribute vec3 normal; attribute vec2 uv; attribute float limb;
uniform mat4 view; uniform mat4 limbs[7];
varying vec2 texture; varying float light; varying float edge;
void main() {
  mat4 m = limbs[int(limb + 0.5)];
  vec4 place = m * vec4(position, 1.0);
  gl_Position = view * place;
  vec3 n = normalize((m * vec4(normal, 0.0)).xyz);
  light = 0.58 + 0.42 * max(0.0, dot(n, normalize(vec3(-0.45, 0.5, 0.85)))) + 0.12 * max(0.0, n.y);
  // Nach unten etwas dunkler, so steht die Figur im Raum.
  light *= 0.84 + 0.18 * clamp(place.y / 30.0, 0.0, 1.0);
  // Licht von hinten rechts in der Farbe des Designs
  edge = max(0.0, dot(n, normalize(vec3(0.9, 0.3, -0.25))));
  texture = uv;
}`
const FRAGMENT = `
precision mediump float;
uniform sampler2D skin; uniform vec3 glow; varying vec2 texture; varying float light; varying float edge;
void main() {
  vec4 c = texture2D(skin, texture);
  if (c.a < 0.1) discard;
  gl_FragColor = vec4(c.rgb * light + glow * edge * (0.18 + 0.5 * c.rgb), 1.0);
}`
const SHADOW_VERTEX = `
attribute vec2 spot; uniform mat4 view; uniform vec2 size; varying vec2 at;
void main() { at = spot; gl_Position = view * vec4(spot.x * size.x, -0.05, spot.y * size.y, 1.0); }`
const SHADOW_FRAGMENT = `
precision mediump float;
varying vec2 at; uniform float strength;
void main() { float d = max(0.0, 1.0 - length(at)); gl_FragColor = vec4(0.0, 0.0, 0.0, d * d * strength); }`

type Matrix = Float32Array<ArrayBuffer>
const multiply = (a: Matrix, b: Matrix): Matrix => {
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!
  return out
}
const matrix = (...rows: number[]): Matrix => new Float32Array(Array.from({ length: 16 }, (_, i) => rows[(i % 4) * 4 + (i >> 2)]!))
const move = (x: number, y: number, z: number): Matrix => matrix(1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1)
const turnX = (a: number): Matrix => matrix(1, 0, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1)
const turnY = (a: number): Matrix => matrix(Math.cos(a), 0, Math.sin(a), 0, 0, 1, 0, 0, -Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1)
const turnZ = (a: number): Matrix => matrix(Math.cos(a), -Math.sin(a), 0, 0, Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
const all = (...m: Matrix[]): Matrix => m.reduce(multiply)

/** Bilder als Data-URL oder Datei der App. */
export const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(src.slice(0, 80)))
    image.src = src
  })

/** Skins von früher sind nur 32 Punkte hoch: Linker Arm und linkes Bein sind dort Spiegelbilder der rechten. */
function modernSkin(image: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, 0)
  if (image.height >= 64) return canvas
  const mirror = (sx: number, dx: number): void => {
    // Seiten eines Arms oder Beins: [Quelle x, y, Breite, Höhe, Ziel x], die Außenseiten tauschen dabei ihren Platz.
    for (const [x, y, w, h, to] of [[4, 0, 4, 4, 4], [8, 0, 4, 4, 8], [0, 4, 4, 12, 8], [4, 4, 4, 12, 4], [8, 4, 4, 12, 0], [12, 4, 4, 12, 12]] as const) {
      ctx.save()
      ctx.translate(dx + to + w, 48 + y)
      ctx.scale(-1, 1)
      ctx.drawImage(image, sx + x, 16 + y, w, h, 0, 0, w, h)
      ctx.restore()
    }
  }
  mirror(0, 16)
  mirror(40, 32)
  // Eine früher ganz gefüllte Hut-Fläche galt als leer.
  const hat = ctx.getImageData(32, 0, 32, 16).data
  if (hat.every((v, i) => i % 4 !== 3 || v === 255)) ctx.clearRect(32, 0, 32, 16)
  return canvas
}

/** Zeichnet eine Spielfigur mit WebGL. Sie atmet, folgt der Maus mit dem Kopf und kann Bewegungen vorführen. */
export class SkinRenderer {
  readonly canvas: HTMLCanvasElement
  readonly #gl: WebGLRenderingContext
  readonly #program: WebGLProgram
  readonly #shadowProgram: WebGLProgram
  readonly #shadow: WebGLBuffer
  readonly #body: WebGLBuffer
  readonly #cape: WebGLBuffer
  readonly #skinTexture: WebGLTexture
  readonly #capeTexture: WebGLTexture
  #count = 0
  #capeCount = 0
  #ready = false
  #pose: Pose = emptyPose()
  #emote: Motion = 'idle'
  #emoteStart = 0
  #clock = 0
  #request = 0
  #shown = ''
  /** Drehung der Figur, von der Maus */
  yaw = 0.42
  pitch = 0.06
  spin = 0
  /** Wohin der Kopf schaut, je -1 bis 1 */
  look = { x: 0, y: 0 }
  /** Farbe des Lichts von hinten, je 0 bis 1 */
  glow: [number, number, number] = [0, 0, 0]

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true })
    if (!gl) throw new Error('WebGL')
    this.#gl = gl
    this.#program = this.#link(VERTEX, FRAGMENT)
    this.#shadowProgram = this.#link(SHADOW_VERTEX, SHADOW_FRAGMENT)
    gl.enable(gl.DEPTH_TEST)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    this.#shadow = gl.createBuffer()!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#shadow)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    this.#body = gl.createBuffer()!
    this.#cape = gl.createBuffer()!
    this.#skinTexture = gl.createTexture()!
    this.#capeTexture = gl.createTexture()!
  }

  #link(vertex: string, fragment: string): WebGLProgram {
    const gl = this.#gl
    const program = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'WebGL')
    return program
  }

  /** Lädt Skin und Cape. Wird inzwischen etwas anderes verlangt, gewinnt das Spätere. */
  async show(skin: string, slim: boolean, cape: string | null): Promise<void> {
    const request = ++this.#request
    // Nur eine andere Haltung: Alles ist schon geladen.
    const key = `${slim}|${skin}|${cape}`
    if (key === this.#shown) return
    const [image, capeImage] = await Promise.all([loadImage(skin), cape ? loadImage(cape).catch(() => null) : null])
    if (request !== this.#request) return
    const picture = modernSkin(image)
    const pixels = picture.getContext('2d')!.getImageData(0, 0, 64, 64).data
    this.#upload(this.#skinTexture, picture)
    this.#count = this.#mesh(this.#body, buildMesh(boxes(slim), 64, 64, (x, y) => pixels[(y * 64 + x) * 4 + 3]! > 25))
    this.#capeCount = 0
    if (capeImage) {
      this.#upload(this.#capeTexture, capeImage)
      this.#capeCount = this.#mesh(this.#cape, buildMesh([CAPE], 64, 32))
    }
    this.#ready = true
    this.#shown = key
  }

  play(emote: Motion): void {
    this.#emote = emote
    this.#emoteStart = this.#clock
  }

  get emote(): Motion {
    return this.#emote
  }

  /** Rückt die Figur sofort in eine Haltung, für Standbilder. */
  freeze(emote: Emote, at: number): void {
    this.#pose = poseFor(emote, at, at)
  }

  /** Ein Schritt weiter. zoom 1 zeigt die ganze Figur mit etwas Luft für Sprünge. */
  frame(seconds: number, zoom = 1, center = 16): void {
    if (seconds > 0) {
      this.#clock += seconds
      let time = this.#clock - this.#emoteStart
      if (time > emoteLength(this.#emote)) {
        this.#emote = 'idle'
        this.#emoteStart = this.#clock
        time = 0
      }
      const target = poseFor(this.#emote, time, this.#clock)
      // Nicht zu weit nach unten, sonst verdeckt der Kopf das Gesicht.
      target.limbs.head[0] += this.look.y * (this.look.y > 0 ? 0.24 : 0.4)
      target.limbs.head[1] += Math.max(-1, Math.min(1, this.look.x * 0.8 - Math.sin(this.yaw) * 0.5))
      follow(this.#pose, target, seconds)
      this.yaw += this.spin * seconds
      this.spin *= Math.exp(-seconds * 3.2)
    }
    this.#draw(zoom, center)
  }

  #upload(texture: WebGLTexture, source: TexImageSource): void {
    const gl = this.#gl
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }

  #mesh(buffer: WebGLBuffer, data: Float32Array<ArrayBuffer>): number {
    const gl = this.#gl
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    return data.length / 9
  }

  #draw(zoom: number, center: number): void {
    const gl = this.#gl
    const { width, height } = this.canvas
    gl.viewport(0, 0, width, height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    if (!this.#ready || !width || !height) return

    const distance = 92
    const focal = (2 * distance * zoom) / 46
    const near = 10
    const far = 260
    const lens = matrix(
      (focal * height) / width, 0, 0, 0, 0, focal, 0, 0,
      0, 0, (far + near) / (near - far), (2 * far * near) / (near - far), 0, 0, -1, 0
    )
    const view = all(lens, move(0, 0, -distance), turnX(this.pitch), move(0, -center, 0))
    const { limbs, lift, yaw, lean } = this.#pose
    this.#drawShadow(view, lift)
    gl.useProgram(this.#program)
    gl.uniformMatrix4fv(gl.getUniformLocation(this.#program, 'view'), false, view)
    gl.uniform3fv(gl.getUniformLocation(this.#program, 'glow'), this.glow)
    const whole = all(move(0, lift, 0), turnY(this.yaw + yaw), turnX(lean))
    const placed = (limb: (typeof LIMBS)[number]): Matrix => {
      const [x, y, z] = JOINTS[limb]
      const [rx, ry, rz] = limbs[limb]
      return all(move(x, y, z), turnZ(rz), turnY(ry), turnX(rx))
    }
    // Beim Verbeugen kippt der Oberkörper um die Hüfte und nimmt Kopf, Arme und Cape mit.
    const [bend, twist, sway] = limbs.body
    const torso = all(move(0, 12, 0), turnZ(sway), turnY(twist), turnX(bend), move(0, -12, 0))
    const out = new Float32Array(16 * LIMBS.length)
    LIMBS.forEach((limb, i) => {
      const local = limb === 'body' ? move(0, 24, 0) : placed(limb)
      out.set(all(whole, ...(limb === 'rightLeg' || limb === 'leftLeg' ? [] : [torso]), local), i * 16)
    })
    gl.uniformMatrix4fv(gl.getUniformLocation(this.#program, 'limbs'), false, out)
    this.#paint(this.#body, this.#skinTexture, this.#count)
    if (this.#capeCount) this.#paint(this.#cape, this.#capeTexture, this.#capeCount)
  }

  /** Weicher Schatten am Boden, blasser und breiter, je höher die Figur springt */
  #drawShadow(view: Matrix, lift: number): void {
    const gl = this.#gl
    const program = this.#shadowProgram
    const high = Math.max(0, lift)
    gl.useProgram(program)
    gl.uniformMatrix4fv(gl.getUniformLocation(program, 'view'), false, view)
    gl.uniform2f(gl.getUniformLocation(program, 'size'), 12 + high * 0.35, 9 + high * 0.3)
    gl.uniform1f(gl.getUniformLocation(program, 'strength'), 0.85 / (1 + high * 0.14))
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#shadow)
    const spot = gl.getAttribLocation(program, 'spot')
    gl.enableVertexAttribArray(spot)
    gl.vertexAttribPointer(spot, 2, gl.FLOAT, false, 0, 0)
    gl.enable(gl.BLEND)
    gl.depthMask(false)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
  }

  #paint(buffer: WebGLBuffer, texture: WebGLTexture, count: number): void {
    const gl = this.#gl
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    let offset = 0
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['limb', 1]] as const) {
      const at = gl.getAttribLocation(this.#program, name)
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, 36, offset)
      offset += size * 4
    }
    gl.drawArrays(gl.TRIANGLES, 0, count)
  }

  dispose(): void {
    this.#request++
    this.#gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

let studio: Promise<SkinRenderer> | null = null
let queue: Promise<unknown> = Promise.resolve()
const shots = new Map<string, Promise<string>>()

/** Standbild für die Karten. Alle teilen sich eine Zeichenfläche, denn Browser erlauben nur wenige davon. */
export function snapshot(skin: string, slim: boolean, cape: string | null, emote: Emote = 'idle', at = 0.4, yaw = 0.5): Promise<string> {
  const key = `${slim}|${emote}|${yaw}|${skin}|${cape}`
  let shot = shots.get(key)
  if (!shot) {
    shot = queue.then(async () => {
      studio ??= Promise.resolve().then(() => {
        const canvas = document.createElement('canvas')
        canvas.width = 300
        canvas.height = 360
        return new SkinRenderer(canvas)
      })
      const renderer = await studio
      await renderer.show(skin, slim, cape)
      renderer.yaw = yaw
      renderer.freeze(emote, at)
      // Sprünge und hohe Arme brauchen mehr Platz nach oben.
      const tall = emote === 'jump' || emote === 'cheer'
      renderer.frame(0, tall ? 0.86 : 1.12, tall ? 19 : emote === 'sit' ? 11 : 16)
      return renderer.canvas.toDataURL()
    })
    queue = shot.catch(() => {})
    if (shots.size > 300) shots.clear()
    shots.set(key, shot)
  }
  return shot
}
