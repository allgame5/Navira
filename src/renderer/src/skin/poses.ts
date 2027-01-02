import { LIMBS, type Limb } from './model.ts'

/** Drehung je Gelenk in Bogenmaß, dazu Höhe und Drehung der ganzen Figur */
export interface Pose { limbs: Record<Limb, [number, number, number]>; lift: number; yaw: number; lean: number }

export const EMOTES = ['idle', 'wave', 'walk', 'run', 'dance', 'cheer', 'clap', 'bow', 'jump', 'spin', 'sit', 'zombie'] as const
export type Emote = (typeof EMOTES)[number]
/** Kleine Regungen zwischendurch, die nicht in der Auswahl stehen */
export const AMBIENT = ['look', 'stretch', 'shift'] as const
export type Motion = Emote | (typeof AMBIENT)[number]

/** Dauer in Sekunden. Was nicht hier steht, läuft weiter, bis etwas anderes gewählt wird. */
const LENGTH: Partial<Record<Motion, number>> = { look: 3.6, stretch: 2.8, shift: 2.6, wave: 2.6, cheer: 2.4, clap: 2.4, bow: 2.2, jump: 1.1, spin: 1.1 }
export const emoteLength = (emote: Motion): number => LENGTH[emote] ?? Infinity

const { sin, cos, PI, abs, max, min } = Math
const smooth = (x: number): number => { const k = min(1, max(0, x)); return k * k * (3 - 2 * k) }

export const emptyPose = (): Pose => ({ limbs: Object.fromEntries(LIMBS.map((l) => [l, [0, 0, 0]])) as unknown as Pose['limbs'], lift: 0, yaw: 0, lean: 0 })

/** t: Sekunden seit Beginn der Bewegung, clock: Sekunden überhaupt, damit das Atmen nie springt */
export function poseFor(emote: Motion, t: number, clock: number): Pose {
  const pose = emptyPose()
  const { limbs } = pose
  const breath = sin(clock * 1.7)
  limbs.rightArm = [0.03 * breath, 0, -0.07 - 0.025 * breath]
  limbs.leftArm = [-0.03 * breath, 0, 0.07 + 0.025 * breath]
  limbs.head = [0.02 * breath, 0.05 * sin(clock * 0.6), 0]
  limbs.cape = [0.13 + 0.03 * sin(clock * 1.3), 0, 0]

  if (emote === 'idle' || emote === 'look' || emote === 'stretch' || emote === 'shift') {
    // Locker stehen: Das Gewicht wandert langsam von einem Bein aufs andere.
    const weight = sin(clock * 0.55)
    limbs.rightLeg = [0.05, 0.06, -0.045]
    limbs.leftLeg = [-0.07, -0.06, 0.05]
    limbs.body = [0.012 * breath, 0, 0.018 * weight]
    limbs.rightArm = [0.07 + 0.04 * breath, 0, -0.1 - 0.03 * breath - 0.015 * weight]
    limbs.leftArm = [-0.05 - 0.04 * breath, 0, 0.1 + 0.03 * breath - 0.015 * weight]
    limbs.head[2] = -0.02 * weight
  }
  if (emote === 'look') {
    const side = smooth(t / 0.5) * smooth((1.7 - t) / 0.4) - smooth((t - 1.6) / 0.5) * smooth((3.5 - t) / 0.5)
    limbs.head[1] += 0.75 * side
    limbs.head[0] -= 0.08 * abs(side)
    limbs.body[1] = 0.14 * side
  } else if (emote === 'stretch') {
    const up = smooth(t / 0.8) * smooth((2.7 - t) / 0.8)
    limbs.rightArm = [-0.25 * up, 0, -0.1 - 2.75 * up]
    limbs.leftArm = [-0.25 * up, 0, 0.1 + 2.75 * up]
    limbs.head[0] -= 0.3 * up
    limbs.body = [-0.1 * up, 0, 0.05 * up * sin(t * 2.4)]
    pose.lift = 0.5 * up
  } else if (emote === 'shift') {
    const k = smooth(t / 0.5) * smooth((2.5 - t) / 0.5)
    limbs.rightLeg = [0.05 - 0.28 * k * abs(sin(t * 5)), 0.06, -0.045]
    limbs.rightArm = [0.07 - 0.55 * k, 0, -0.1 + 0.25 * k]
    limbs.head[0] += 0.18 * k
  } else if (emote === 'walk' || emote === 'run') {
    const fast = emote === 'run'
    const swing = sin(t * (fast ? 11 : 6.2)) * (fast ? 1.05 : 0.62)
    limbs.rightLeg = [swing, 0, 0]
    limbs.leftLeg = [-swing, 0, 0]
    limbs.rightArm = [-swing * 0.9, 0, -0.08]
    limbs.leftArm = [swing * 0.9, 0, 0.08]
    limbs.cape[0] = (fast ? 0.95 : 0.4) + 0.08 * abs(swing)
    pose.lift = abs(sin(t * (fast ? 11 : 6.2))) * (fast ? 1.1 : 0.4)
    pose.lean = fast ? 0.16 : 0.03
  } else if (emote === 'wave') {
    limbs.rightArm = [0, 0, -2.55 + 0.35 * sin(t * 11)]
    limbs.head = [0, 0.1, 0.12]
  } else if (emote === 'dance') {
    const beat = t * 7.4
    limbs.rightArm = [-1.5 + 0.9 * sin(beat), 0, -0.45 - 0.25 * cos(beat)]
    limbs.leftArm = [-1.5 - 0.9 * sin(beat), 0, 0.45 - 0.25 * cos(beat)]
    limbs.rightLeg = [0.28 * sin(beat), 0, -0.1]
    limbs.leftLeg = [-0.28 * sin(beat), 0, 0.1]
    limbs.head = [0.14 * sin(beat * 2), 0.22 * sin(beat), 0.08 * sin(beat)]
    limbs.body = [0, 0, 0.07 * sin(beat)]
    limbs.cape[0] = 0.35 + 0.15 * sin(beat * 2)
    pose.lift = 0.9 * abs(sin(beat))
    pose.yaw = 0.35 * sin(beat / 2)
  } else if (emote === 'cheer') {
    limbs.rightArm = [0, 0, -2.65 + 0.28 * sin(t * 13)]
    limbs.leftArm = [0, 0, 2.65 - 0.28 * sin(t * 13)]
    limbs.head = [-0.22, 0, 0]
    limbs.cape[0] = 0.5
    pose.lift = 3.2 * abs(sin(t * 6.5))
  } else if (emote === 'clap') {
    const open = 0.5 + 0.5 * sin(t * 15)
    limbs.rightArm = [-1.35, 0.25 + 0.45 * (1 - open), 0]
    limbs.leftArm = [-1.35, -0.25 - 0.45 * (1 - open), 0]
    limbs.head = [0.08, 0, 0.05 * sin(t * 7)]
  } else if (emote === 'bow') {
    const down = smooth(t / 0.55) * smooth((2.2 - t) / 0.6)
    limbs.body = [0.75 * down, 0, 0]
    limbs.head = [0.95 * down, 0, 0]
    limbs.rightArm = [-0.95 * down, 0, 0.45 * down - 0.07]
    limbs.leftArm = [0.7 * down, 0, 0.12]
    limbs.cape[0] = 0.13 + 0.8 * down
  } else if (emote === 'jump') {
    const k = min(1, t / 1)
    const crouch = smooth(k / 0.2) * smooth((0.35 - k) / 0.15)
    const air = sin(PI * min(1, max(0, (k - 0.25) / 0.65)))
    pose.lift = 9 * air - 1.2 * crouch
    limbs.rightArm = [0.5 * crouch - 2.2 * air, 0, -0.1 - 0.5 * air]
    limbs.leftArm = [0.5 * crouch - 2.2 * air, 0, 0.1 + 0.5 * air]
    limbs.rightLeg = [-0.5 * air, 0, 0]
    limbs.leftLeg = [0.35 * air, 0, 0]
    limbs.cape[0] = 0.13 + 1.1 * air
  } else if (emote === 'spin') {
    const k = smooth(t / 1)
    pose.yaw = 2 * PI * k
    const out = sin(PI * k)
    limbs.rightArm = [0, 0, -0.07 - 1.1 * out]
    limbs.leftArm = [0, 0, 0.07 + 1.1 * out]
    limbs.cape[0] = 0.13 + 1.1 * out
    pose.lift = 2.5 * out
  } else if (emote === 'sit') {
    limbs.rightLeg = [-1.42, 0.3, 0]
    limbs.leftLeg = [-1.42, -0.3, 0]
    limbs.rightArm = [-0.55, 0, 0]
    limbs.leftArm = [-0.55, 0, 0]
    limbs.cape[0] = 0.3
    pose.lift = -10
  } else if (emote === 'zombie') {
    limbs.rightArm = [-1.5 + 0.07 * sin(t * 2.2), -0.08, 0]
    limbs.leftArm = [-1.5 - 0.07 * sin(t * 2.2), 0.08, 0]
    limbs.rightLeg = [0.35 * sin(t * 3), 0, 0]
    limbs.leftLeg = [-0.35 * sin(t * 3), 0, 0]
    limbs.head = [0.12, 0, 0.18 * sin(t * 1.5)]
  }
  return pose
}

/** Nähert jede Drehung weich dem Ziel. So gehen Bewegungen ohne Ruck ineinander über. */
export function follow(pose: Pose, target: Pose, seconds: number): void {
  const k = 1 - Math.exp(-seconds * 16)
  for (const limb of LIMBS) for (const axis of [0, 1, 2] as const) pose.limbs[limb][axis] += (target.limbs[limb][axis] - pose.limbs[limb][axis]) * k
  pose.lift += (target.lift - pose.lift) * k
  pose.lean += (target.lean - pose.lean) * k
  // Nach einer ganzen Umdrehung steht die Figur wieder vorn, ohne zurückzudrehen.
  let turn = target.yaw - pose.yaw
  if (Math.abs(turn) > PI) {
    pose.yaw += 2 * PI * Math.sign(turn)
    turn = target.yaw - pose.yaw
  }
  pose.yaw += turn * k
}
