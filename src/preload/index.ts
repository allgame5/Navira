import { contextBridge, ipcRenderer } from 'electron'
import { API_METHODS, EVENT_NAMES, type Api, type Bridge, type IpcResult } from '../shared/types.ts'

const invoke = async (method: string, args: unknown[]): Promise<unknown> => {
  const result = (await ipcRenderer.invoke(method, ...args)) as IpcResult
  if (!result.ok) throw new Error(result.error)
  return result.data
}

const bridge: Bridge = {
  api: Object.fromEntries(API_METHODS.map((m) => [m, (...args: unknown[]) => invoke(m, args)])) as unknown as Api,
  on: (event, handler) => {
    if (!(EVENT_NAMES as readonly string[]).includes(event)) throw new Error(`Unbekanntes Ereignis: ${event}`)
    const listener = (_: unknown, payload: any): void => handler(payload)
    ipcRenderer.on(event, listener)
    return () => ipcRenderer.off(event, listener)
  }
}

contextBridge.exposeInMainWorld('navira', bridge)
