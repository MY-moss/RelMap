import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { requireCredentialBackend } from '../../electron/ipc/credential-backend'

// Replace only OS/Electron at the boundary. File IO and the production store are real.
// The in-memory map imitates an opaque external vault; this is not an encryption test.
const state = vi.hoisted(() => ({
  dir: '', available: true, backend: 'gnome_libsecret', values: new Map<string, string>(),
}))
vi.mock('electron', () => ({
  app: { getPath: () => state.dir },
  safeStorage: {
    isEncryptionAvailable: () => state.available,
    getSelectedStorageBackend: () => state.backend,
    encryptString: (value: string) => {
      const handle = 'synthetic-handle-' + state.values.size
      state.values.set(handle, value)
      return Buffer.from(handle)
    },
    decryptString: (buf: Buffer) => {
      const value = state.values.get(buf.toString())
      if (value === undefined) throw Error('unreadable handle')
      return value
    },
  },
}))
vi.mock('../../electron/logger', () => ({ logger: { info: vi.fn() } }))
import { saveCredentials, getCredentials, hasCredentials, deleteCredentials } from '../../electron/ipc/credentials-manager'

const cred = { accessToken: 'unit-test-fixture', scope: 'read' }
const file = () => path.join(state.dir, 'oauth-credentials.enc')
beforeEach(() => {
  state.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relmap-test-'))
  state.available = true
  state.backend = 'gnome_libsecret'
  state.values.clear()
})
afterEach(() => fs.rmSync(state.dir, { recursive: true, force: true }))
describe('OAuth store', () => {
  it('round-trips through the vault and preserves unrelated entries', () => {
    saveCredentials('alpha', 'one', cred)
    saveCredentials('beta', 'two', { ...cred, accessToken: 'fixture-2' })
    expect(getCredentials('alpha', 'one')?.accessToken).toBe(cred.accessToken)
    expect(Buffer.from(fs.readFileSync(file(), 'utf8'), 'base64').toString()).not.toContain(cred.accessToken)
    if (process.platform !== 'win32') expect(fs.statSync(file()).mode & 0o777).toBe(0o600)
    deleteCredentials('alpha', 'one')
    expect(hasCredentials('alpha', 'one')).toBe(false)
    expect(getCredentials('beta', 'two')?.accessToken).toBe('fixture-2')
  })
  it('never creates a plaintext fallback on first save', () => {
    state.available = false
    expect(() => saveCredentials('alpha', 'one', cred)).toThrow()
    expect(fs.readdirSync(state.dir)).toEqual([])
  })
  it('never overwrites an existing vault when the keyring is locked', () => {
    saveCredentials('alpha', 'one', cred)
    const original = fs.readFileSync(file())
    state.available = false
    expect(() => getCredentials('alpha', 'one')).toThrow()
    expect(() => deleteCredentials('alpha', 'one')).toThrow()
    expect(() => saveCredentials('beta', 'two', cred)).toThrow()
    expect(fs.readFileSync(file())).toEqual(original)
    state.available = true
    expect(getCredentials('alpha', 'one')?.accessToken).toBe(cred.accessToken)
  })
  it.each(['not a vault', Buffer.from(JSON.stringify({ 'alpha:one': cred })).toString('base64')])(
    'preserves unreadable and legacy plaintext stores', bytes => {
      fs.writeFileSync(file(), bytes)
      expect(() => saveCredentials('beta', 'two', cred)).toThrow()
      expect(fs.readFileSync(file(), 'utf8')).toBe(bytes)
    })
  it.each(['basic_text', 'unknown', 'unrecognised'])('rejects Linux backend %s', backend => {
    expect(() => requireCredentialBackend('linux', { isEncryptionAvailable: () => true,
      getSelectedStorageBackend: () => backend })).toThrow()
  })
  it('accepts DPAPI/Keychain without querying Linux-only methods', () => {
    for (const platform of ['win32', 'darwin']) {
      expect(() => requireCredentialBackend(platform, { isEncryptionAvailable: () => true })).not.toThrow()
    }
  })
})

it('rotates the stored credential and leaves a missing delete as a no-op', () => {
  saveCredentials('alpha', 'one', { ...cred, refreshToken: 'fixture-first' })
  saveCredentials('alpha', 'one', { accessToken: 'fixture-next', scope: 'read' })
  const current = getCredentials('alpha', 'one')
  expect(current?.accessToken).toBe('fixture-next')
  expect(current?.refreshToken).toBeUndefined()
  const before = fs.readFileSync(file())
  deleteCredentials('unrelated', 'missing')
  expect(fs.readFileSync(file())).toEqual(before)
})
