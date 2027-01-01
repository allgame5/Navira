/**
 * Die Spielfigur als Kästen. Maße in Modellpunkten wie in Minecraft, 16 Punkte sind ein Block.
 * Jeder Kasten hängt an einem Gelenk, um das er sich dreht.
 */
export const LIMBS = ['head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg', 'cape'] as const
export type Limb = (typeof LIMBS)[number]

interface Box {
  limb: Limb
  /** Ecke mit den kleinsten Werten, vom Gelenk aus */
  from: [number, number, number]
  size: [number, number, number]
  /** Linke obere Ecke auf der Textur */
  uv: [number, number]
  /** Zweite Schicht: etwas größer und mit durchsichtigen Stellen */
  grow: number
}

/** Höhe über dem Boden und Seite, vom Betrachter aus gesehen ist rechts der linke Arm. */
export const JOINTS: Record<Limb, [number, number, number]> = {
  head: [0, 24, 0], body: [0, 24, 0], rightArm: [-5, 22, 0], leftArm: [5, 22, 0], rightLeg: [-1.9, 12, 0], leftLeg: [1.9, 12, 0], cape: [0, 24, -2]
}

export function boxes(slim: boolean): Box[] {
  const arm = slim ? 3 : 4
  const box = (limb: Limb, from: Box['from'], size: Box['size'], uv: Box['uv'], over: Box['uv'], grow: number): Box[] => [
    { limb, from, size, uv, grow: 0 }, { limb, from, size, uv: over, grow }
  ]
  return [
    ...box('head', [-4, 0, -4], [8, 8, 8], [0, 0], [32, 0], 0.5),
    ...box('body', [-4, -12, -2], [8, 12, 4], [16, 16], [16, 32], 0.25),
    ...box('rightArm', [1 - arm, -10, -2], [arm, 12, 4], [40, 16], [40, 32], 0.25),
    ...box('leftArm', [-1, -10, -2], [arm, 12, 4], [32, 48], [48, 48], 0.25),
    ...box('rightLeg', [-2, -12, -2], [4, 12, 4], [0, 16], [0, 32], 0.25),
    ...box('leftLeg', [-2, -12, -2], [4, 12, 4], [16, 48], [0, 48], 0.25)
  ]
}

/** Das Cape hängt hinten und zeigt seine Vorderseite nach außen. */
export const CAPE: Box = { limb: 'cape', from: [-5, -16, -1], size: [10, 16, 1], uv: [0, 0], grow: 0 }

/** Punkte zu je 9 Werten: Ort, Normale, Textur, Gelenk. Zwei Dreiecke je Seite. */
export function buildMesh(list: Box[], width: number, height: number): Float32Array<ArrayBuffer> {
  const out: number[] = []
  for (const { limb, from, size: [w, h, d], uv: [u, v], grow } of list) {
    const [x0, y0, z0] = from.map((n) => n - grow) as [number, number, number]
    const [x1, y1, z1] = [from[0] + w + grow, from[1] + h + grow, from[2] + d + grow]
    const back = limb === 'cape'
    const face = (corners: number[][], normal: number[], [fu, fv, fw, fh]: number[], flip = false): void => {
      const [l, r] = flip ? [fu! + fw!, fu!] : [fu!, fu! + fw!]
      const tex = [[l, fv!], [l, fv! + fh!], [r, fv! + fh!], [r, fv!]]
      for (const i of [0, 1, 2, 0, 2, 3]) out.push(...corners[i]!, ...normal, tex[i]![0]! / width, tex[i]![1]! / height, LIMBS.indexOf(limb))
    }
    const front = [u + d, v + d, w, h]
    const rear = [u + d + w + d, v + d, w, h]
    // Reihenfolge der Ecken: oben links, unten links, unten rechts, oben rechts, jeweils von außen gesehen
    face([[x0, y1, z1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1]], [0, 0, 1], back ? rear : front)
    face([[x1, y1, z0], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0]], [0, 0, -1], back ? front : rear)
    face([[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]], [-1, 0, 0], [u, v + d, d, h])
    face([[x1, y1, z1], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0]], [1, 0, 0], [u + d + w, v + d, d, h])
    face([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0], [u + d, v, w, d])
    face([[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]], [0, -1, 0], [u + d + w, v, w, d])
  }
  return new Float32Array(out)
}
