import type { Bridge } from '../../shared/types.ts'

declare global {
  interface Window {
    navira: Bridge
  }
}
