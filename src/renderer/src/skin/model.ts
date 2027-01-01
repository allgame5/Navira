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
  outer: boolean
}

/** Höhe über dem Boden und Seite, vom Betrachter aus gesehen ist rechts der linke Arm. */
export const JOINTS: Record<Limb, [number, number, number]> = {
  head: [0, 24, 0], body: [0, 24, 0], rightArm: [-5, 22, 0], leftArm: [5, 22, 0], rightLeg: [-1.9, 12, 0], leftLeg: [1.9, 12, 0], cape: [0, 24, -2]
}

/** Arme und Beine liegen sonst genau in der Fläche des Nachbarn und flimmern. */
const BASE: Partial<Record<Limb, number>> = { rightArm: 0.03, leftArm: 0.03, leftLeg: -0.03 }

export function boxes(slim: boolean): Box[] {
  const arm = slim ? 3 : 4
  const box = (limb: Limb, from: Box['from'], size: Box['size'], uv: Box['uv'], over: Box['uv'], grow: number): Box[] => [
    { limb, from, size, uv, grow: BASE[limb] ?? 0, outer: false }, { limb, from, size, uv: over, grow, outer: true }
  ]
  return [
    ...box('head', [-4, 0, -4], [8, 8, 8], [0, 0], [32, 0], 0.58),
    ...box('body', [-4, -12, -2], [8, 12, 4], [16, 16], [16, 32], 0.4),
    ...box('rightArm', [1 - arm, -10, -2], [arm, 12, 4], [40, 16], [40, 32], 0.36),
    ...box('leftArm', [-1, -10, -2], [arm, 12, 4], [32, 48], [48, 48], 0.36),
    ...box('rightLeg', [-2, -12, -2], [4, 12, 4], [0, 16], [0, 32], 0.3),
    ...box('leftLeg', [-2, -12, -2], [4, 12, 4], [16, 48], [0, 48], 0.27)
  ]
}

/** Das Cape hängt hinten und zeigt seine Vorderseite nach außen. */
export const CAPE: Box = { limb: 'cape', from: [-5, -16, -1], size: [10, 16, 1], uv: [0, 0], grow: 0, outer: false }

/**
 * Punkte zu je 9 Werten: Ort, Normale, Textur, Gelenk. Zwei Dreiecke je Seite.
 * Mit solid wird die zweite Schicht plastisch: Jeder sichtbare Punkt der Textur steht als kleiner Block ab, Haare und Kapuzen bekommen echte Kanten.
 */
export function buildMesh(list: Box[], width: number, height: number, solid?: (x: number, y: number) => boolean): Float32Array<ArrayBuffer> {
  const out: number[] = []
  for (const { limb, from, size: [w, h, d], uv: [u, v], grow, outer } of list) {
    const [x0, y0, z0] = from.map((n) => n - grow) as [number, number, number]
    const [x1, y1, z1] = [from[0] + w + grow, from[1] + h + grow, from[2] + d + grow]
    const back = limb === 'cape'
    const quad = (corners: number[][], normal: number[], tex: number[][]): void => {
      for (const i of [0, 1, 2, 0, 2, 3]) out.push(...corners[i]!, ...normal, tex[i]![0]! / width, tex[i]![1]! / height, LIMBS.indexOf(limb))
    }
    const raised = (corners: number[][], normal: number[], [fu, fv, fw, fh]: number[]): void => {
      const [tl, bl, , tr] = corners as [number[], number[], number[], number[]]
      const point = (i: number, j: number, deep: number): number[] => tl.map((c, n) => c + ((tr[n]! - c) * i) / fw! + ((bl[n]! - c) * j) / fh! - normal[n]! * deep)
      const right = tl.map((c, n) => Math.sign(tr[n]! - c))
      const down = tl.map((c, n) => Math.sign(bl[n]! - c))
      const flip = (n: number[]): number[] => n.map((c) => -c)
      const filled = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < fw! && j < fh! && solid!(fu! + i, fv! + j)
      // Kanten am Rand des Kastens rücken ein Haar nach innen, sonst flimmern sie mit der Nachbarseite.
      const edge = 0.01
      for (let j = 0; j < fh!; j++) for (let i = 0; i < fw!; i++) {
        if (!filled(i, j)) continue
        const middle = [fu! + i + 0.5, fv! + j + 0.5]
        const tex = [middle, middle, middle, middle]
        const [l, r, t, b] = [i || edge, i + 1 === fw ? i + 1 - edge : i + 1, j || edge, j + 1 === fh ? j + 1 - edge : j + 1]
        quad([point(i, j, 0), point(i, j + 1, 0), point(i + 1, j + 1, 0), point(i + 1, j, 0)], normal, tex)
        if (!filled(i - 1, j)) quad([point(l, j, grow), point(l, j + 1, grow), point(l, j + 1, 0), point(l, j, 0)], flip(right), tex)
        if (!filled(i + 1, j)) quad([point(r, j, 0), point(r, j + 1, 0), point(r, j + 1, grow), point(r, j, grow)], right, tex)
        if (!filled(i, j - 1)) quad([point(i, t, grow), point(i, t, 0), point(i + 1, t, 0), point(i + 1, t, grow)], flip(down), tex)
        if (!filled(i, j + 1)) quad([point(i, b, 0), point(i, b, grow), point(i + 1, b, grow), point(i + 1, b, 0)], down, tex)
      }
    }
    const face = (corners: number[][], normal: number[], [fu, fv, fw, fh]: number[], flip = false): void => {
      if (outer && solid) return raised(corners, normal, [fu!, fv!, fw!, fh!])
      const [l, r] = flip ? [fu! + fw!, fu!] : [fu!, fu! + fw!]
      const tex = [[l, fv!], [l, fv! + fh!], [r, fv! + fh!], [r, fv!]]
      quad(corners, normal, tex)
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
