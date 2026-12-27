import { afterAll, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const userData = mkdtempSync(join(tmpdir(), 'relmap-unit-'))
// A developer may invoke the suite from inside a live Vite shell. Never
// inherit its application data root for contact or plugin integration tests.
vi.stubEnv('VITE_DEV_SERVER_URL', '')
vi.stubEnv('APP_ROOT', userData)
afterAll(() => {
  vi.unstubAllEnvs()
  rmSync(userData, { recursive: true, force: true })
})
vi.mock('../electron/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }, logIpcError: vi.fn(),
}))

vi.mock('electron', () => ({
  app: {
    getPath: () => userData,
    getVersion: () => '1.0.0',
    on: vi.fn(),
    isReady: () => true,
    whenReady: () => Promise.resolve(),
    quit: vi.fn(),
  },
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (s: string) => Buffer.from(s),
    decryptString: (b: Buffer) => b.toString(),
  },
  Notification: vi.fn(),
  BrowserWindow: vi.fn(),
  dialog: {
    showOpenDialog: vi.fn(),
    showSaveDialog: vi.fn(),
  },
  contextBridge: {
    exposeInMainWorld: vi.fn(),
  },
  ipcRenderer: {
    invoke: vi.fn(),
    on: vi.fn(),
    removeAllListeners: vi.fn(),
  },
}))
