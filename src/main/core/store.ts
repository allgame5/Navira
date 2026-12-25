import { readFileSync, renameSync, writeFileSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { paths } from './paths.ts'

/** Kleine JSON-Ablage. Schreibt erst in eine Temp-Datei, damit ein Absturz nie eine halbe Datei hinterlässt. */
export class JsonStore<T> {
  #file: string
  #fallback: () => T
  #value: T | undefined

  constructor(file: string, fallback: () => T) {
    this.#file = file
    this.#fallback = fallback
  }

  get(): T {
    if (this.#value !== undefined) return this.#value
    const path = join(paths.config, this.#file)
    let raw: string | null = null
    try {
      raw = readFileSync(path, 'utf8')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
    if (raw !== null) {
      try {
        return (this.#value = JSON.parse(raw) as T)
      } catch {
        copyFileSync(path, `${path}.defekt`)
      }
    }
    return (this.#value = this.#fallback())
  }

  set(value: T): T {
    const path = join(paths.config, this.#file)
    writeFileSync(`${path}.tmp`, JSON.stringify(value, null, 2))
    renameSync(`${path}.tmp`, path)
    return (this.#value = value)
  }
}
