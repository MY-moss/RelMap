import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { createCipheriv, randomBytes } from 'node:crypto'

const state = vi.hoisted(() => ({
  dir: '', available: true, backend: 'gnome_libsecret', values: new Map<string, string>(),
  handlers: new Map<string, (...args: unknown[]) => Promise<{ success: boolean; data?: unknown; error?: string }>>(),
}))
vi.mock('electron', () => ({
  app: { getPath: () => state.dir },
  ipcMain: { handle: (name: string, handler: (typeof state.handlers extends Map<string, infer T> ? T : never)) =>
    state.handlers.set(name, handler) },
  safeStorage: {
    isEncryptionAvailable: () => state.available,
    getSelectedStorageBackend: () => state.backend,
    encryptString: (value: string) => {
      const handle = 'fixture-handle-' + state.values.size
      state.values.set(handle, value)
      return Buffer.from(handle)
    },
    decryptString: (bytes: Buffer) => {
      const value = state.values.get(bytes.toString())
      if (value === undefined) throw Error('unreadable fixture')
      return value
    },
  },
}))
const fixture = 'synthetic-value-only'
const cfg = () => path.join(state.dir, 'app-config.json')
const master = () => path.join(state.dir, '.master-key.enc')
const key = () => JSON.parse(fs.readFileSync(cfg(), 'utf8')).aiProviders.test.apiKey as string
const providers = (apiKey: string) => ({ aiProviders: { test: { enabled: true, baseUrl: 'https://example.invalid/v1', apiKey } } })
const call = (name: string, ...args: unknown[]) => state.handlers.get(name)!(null, ...args)
const writeFixture = (value: string) => fs.writeFileSync(cfg(), JSON.stringify(providers(value)))
const fetchMock = vi.fn(() => { throw Error('unexpected network attempt') })
beforeAll(async () => {
  state.dir = fs.mkdtempSync(path.join(tmpdir(), 'relmap-byok-test-'))
  const { registerAppConfigIPC } = await import('../../electron/ipc/app-config.ipc')
  const { registerAIChatIPC } = await import('../../electron/ipc/ai_chat.ipc')
  registerAppConfigIPC()
  registerAIChatIPC()
})
beforeEach(() => {
  state.available = true
  state.backend = 'gnome_libsecret'
  state.values.clear()
  for (const name of fs.readdirSync(state.dir)) fs.unlinkSync(path.join(state.dir, name))
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())
afterAll(() => fs.rmSync(state.dir, { recursive: true, force: true }))

describe('AI key storage through production IPC handlers', () => {
  it('seals on save, masks config and preserves an untouched key on settings changes', async () => {
    expect((await call('app:saveConfig', providers(fixture))).success).toBe(true)
    expect(fs.readFileSync(cfg(), 'utf8')).not.toContain(fixture)
    const stored = key()
    expect(stored).toMatch(/^osvault:v1:/)
    expect((await call('app:getApiKey', 'test')).data).toBe(fixture)
    expect((await call('app:getConfig')).data).toMatchObject({ aiProviders: { test: { apiKey: '***' } } })
    expect((await call('app:getStartupConfig')).data).toMatchObject({ config: { aiProviders: { test: { apiKey: '***' } } } })
    expect((await call('app:saveConfig', providers('***'))).success).toBe(true)
    expect((await call('app:saveConfig', { darkMode: true })).success).toBe(true)
    expect(key()).toBe(stored)
    expect((await call('app:saveConfig', providers(''))).success).toBe(true)
    expect((await call('app:getApiKey', 'test')).data).toBeNull()
  })
  it('new secrets cannot be saved without a keyring, including on a fresh install', async () => {
    state.available = false
    expect((await call('app:saveApiKey', 'test', fixture)).success).toBe(false)
    expect((await call('app:saveConfig', providers(fixture))).success).toBe(false)
    expect(fs.readdirSync(state.dir)).toEqual([])
  })
  it('keeps an existing file byte-for-byte when overwriting a secret fails', async () => {
    await call('app:saveApiKey', 'test', fixture)
    const original = fs.readFileSync(cfg())
    state.available = false
    expect((await call('app:saveConfig', providers('new-fixture'))).success).toBe(false)
    expect((await call('app:getApiKey', 'test')).success).toBe(false)
    expect(fs.readFileSync(cfg())).toEqual(original)
  })
  it.each([fixture, 'a5'.repeat(40)])('does not use or rewrite unreadable legacy credentials', async old => {
    writeFixture(old)
    const original = fs.readFileSync(cfg())
    expect((await call('app:getApiKey', 'test')).success).toBe(false)
    expect((await call('ai:chat', { messages: [{ role: 'user', content: 'fixture' }] })).success).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
    expect((await call('app:saveConfig', providers('***'))).success).toBe(false)
    expect((await call('app:saveConfig', { darkMode: true })).success).toBe(false)
    expect(fs.readFileSync(cfg())).toEqual(original)
    expect(fs.existsSync(master())).toBe(false)
    expect((await call('app:saveConfig', providers('rotated-fixture'))).success).toBe(true)
    expect((await call('app:getApiKey', 'test')).data).toBe('rotated-fixture')
  })
  it('preserves malformed config rather than silently replacing it', async () => {
    fs.writeFileSync(cfg(), '{broken')
    expect((await call('app:saveConfig', { darkMode: true })).success).toBe(false)
    expect(fs.readFileSync(cfg(), 'utf8')).toBe('{broken')
  })
  it('opens an old protected record using its original OS-wrapped random key, without rewriting', async () => {
    const secret = randomBytes(32)
    const iv = randomBytes(16)
    const cipher = createCipheriv('aes-256-gcm', secret, iv)
    const body = Buffer.concat([cipher.update(fixture, 'utf8'), cipher.final()])
    writeFixture(Buffer.concat([iv, cipher.getAuthTag(), body]).toString('hex'))
    state.values.set('old-master-handle', secret.toString('base64'))
    fs.writeFileSync(master(), 'old-master-handle')
    const original = fs.readFileSync(cfg())
    expect((await call('app:getApiKey', 'test')).data).toBe(fixture)
    expect(fs.readFileSync(cfg())).toEqual(original)
    state.values.clear()
    expect((await call('app:getApiKey', 'test')).success).toBe(false)
    expect(fs.readFileSync(master(), 'utf8')).toBe('old-master-handle')
  })
})

it('does not drop one update when two settings saves arrive together', async () => {
  const results = await Promise.all([
    call('app:saveApiKey', 'test', fixture),
    call('app:saveConfig', { darkMode: true, sentryEnabled: false }),
  ])
  expect(results.map(result => result.success)).toEqual([true, true])
  expect((await call('app:getConfig')).data).toMatchObject({
    darkMode: true, sentryEnabled: false, aiProviders: { test: { apiKey: '***' } },
  })
  expect((await call('app:getApiKey', 'test')).data).toBe(fixture)
  expect(fetchMock).not.toHaveBeenCalled()
})
