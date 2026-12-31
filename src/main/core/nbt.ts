/** NBT, das Format von Minecraft für Dateien wie servers.dat. Unbekanntes bleibt beim Lesen und Schreiben erhalten. */
export interface Tag { type: number; value: any }
export type Compound = Map<string, Tag>
const [END, BYTE, SHORT, INT, LONG, FLOAT, DOUBLE, BYTES, STRING, LIST, COMPOUND, INTS, LONGS] = Array.from({ length: 13 }, (_, i) => i) as [number, number, number, number, number, number, number, number, number, number, number, number, number]
const MAX_DEPTH = 64

/** Java schreibt jede Hälfte eines Emojis einzeln, das kann Buffer nicht lesen. */
function decode(b: Buffer): string {
  let out = ''
  for (let i = 0; i < b.length; ) {
    const c = b[i]!
    if (c < 0x80) { out += String.fromCharCode(c); i += 1 }
    else if (c >> 5 === 6) { out += String.fromCharCode(((c & 31) << 6) | (b[i + 1]! & 63)); i += 2 }
    else { out += String.fromCharCode(((c & 15) << 12) | ((b[i + 1]! & 63) << 6) | (b[i + 2]! & 63)); i += 3 }
  }
  return out
}

function encode(s: string): Buffer {
  const out: number[] = []
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c > 0 && c < 0x80) out.push(c)
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63))
    else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63))
  }
  return Buffer.from(out)
}

export function readNbt(b: Buffer): Compound {
  let at = 0
  const take = (n: number): number => {
    if (n < 0 || at + n > b.length) throw new Error('NBT: Datei ist unvollständig')
    return (at += n) - n
  }
  const text = (): string => { const n = b.readUInt16BE(take(2)); const from = take(n); return decode(b.subarray(from, from + n)) }
  const raw = (size: number): Buffer => { const n = b.readInt32BE(take(4)); const from = take(n * size); return Buffer.from(b.subarray(from, from + n * size)) }
  const read = (type: number, depth: number): any => {
    if (depth > MAX_DEPTH) throw new Error('NBT: zu tief verschachtelt')
    if (type === BYTE) return b.readInt8(take(1))
    if (type === SHORT) return b.readInt16BE(take(2))
    if (type === INT) return b.readInt32BE(take(4))
    if (type === LONG) return b.readBigInt64BE(take(8))
    if (type === FLOAT) return b.readFloatBE(take(4))
    if (type === DOUBLE) return b.readDoubleBE(take(8))
    if (type === BYTES) return raw(1)
    if (type === INTS) return raw(4)
    if (type === LONGS) return raw(8)
    if (type === STRING) return text()
    if (type === LIST) {
      const item = b.readUInt8(take(1))
      const n = b.readInt32BE(take(4))
      return { item, values: Array.from({ length: Math.max(0, Math.min(n, b.length)) }, () => read(item, depth + 1)) }
    }
    if (type === COMPOUND) {
      const out: Compound = new Map()
      for (let t = b.readUInt8(take(1)); t !== END; t = b.readUInt8(take(1))) {
        const name = text()
        out.set(name, { type: t, value: read(t, depth + 1) })
      }
      return out
    }
    throw new Error(`NBT: unbekannter Typ ${type}`)
  }
  if (b.readUInt8(take(1)) !== COMPOUND) throw new Error('NBT: kein Compound')
  text()
  return read(COMPOUND, 0) as Compound
}

export function writeNbt(root: Compound): Buffer {
  const parts: Buffer[] = []
  const num = (size: number, put: (b: Buffer) => void): void => { const b = Buffer.alloc(size); put(b); parts.push(b) }
  const text = (s: string): void => { const b = encode(s); num(2, (x) => x.writeUInt16BE(b.length)); parts.push(b) }
  const raw = (b: Buffer, size: number): void => { num(4, (x) => x.writeInt32BE(b.length / size)); parts.push(b) }
  const write = (type: number, v: any): void => {
    if (type === BYTE) num(1, (b) => b.writeInt8(v))
    else if (type === SHORT) num(2, (b) => b.writeInt16BE(v))
    else if (type === INT) num(4, (b) => b.writeInt32BE(v))
    else if (type === LONG) num(8, (b) => b.writeBigInt64BE(v))
    else if (type === FLOAT) num(4, (b) => b.writeFloatBE(v))
    else if (type === DOUBLE) num(8, (b) => b.writeDoubleBE(v))
    else if (type === BYTES) raw(v, 1)
    else if (type === INTS) raw(v, 4)
    else if (type === LONGS) raw(v, 8)
    else if (type === STRING) text(v)
    else if (type === LIST) {
      num(5, (b) => { b.writeUInt8(v.item); b.writeInt32BE(v.values.length, 1) })
      for (const x of v.values) write(v.item, x)
    } else {
      for (const [name, tag] of v as Compound) { num(1, (b) => b.writeUInt8(tag.type)); text(name); write(tag.type, tag.value) }
      num(1, () => {})
    }
  }
  num(1, (b) => b.writeUInt8(COMPOUND))
  text('')
  write(COMPOUND, root)
  return Buffer.concat(parts)
}

export const string = (value: string): Tag => ({ type: STRING, value })
export const byte = (value: number): Tag => ({ type: BYTE, value })
export const compounds = (values: Compound[]): Tag => ({ type: LIST, value: { item: COMPOUND, values } })
