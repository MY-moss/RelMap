import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from '@playwright/test'

if (process.platform !== 'win32') throw Error('Requires a Windows desktop session')
const profile = await mkdtemp(join(tmpdir(), 'relmap-windows-smoke-'))
const executablePath = resolve('release_v4/win-unpacked/RelMap.exe')
const fixture = 'relmap-dummy-offline-smoke'
let application
async function launch() {
  application = await electron.launch({
    executablePath,
    args: ['--user-data-dir=' + profile],
    timeout: 60_000,
  })
  const page = await application.firstWindow({ timeout: 45_000 })
  await page.waitForFunction(() => !!window.electronAPI?.app, undefined, { timeout: 30_000 })
  assert.equal(await application.evaluate(({ app }) => app.isPackaged), true)
  const actualProfile = await application.evaluate(({ app }) => app.getPath('userData'))
  assert.equal(resolve(actualProfile).toLowerCase(), resolve(profile).toLowerCase(), 'Expected disposable userData')
  await page.waitForFunction(() => (document.querySelector('#root')?.innerText || '').trim().length > 0)
  return page
}
try {
  const page = await launch()
  const created = await page.evaluate(() => window.electronAPI.person.create({ name: 'Windows fixture' }))
  assert.equal(created.success, true)
  assert.ok(created.data.id)
  const saved = await page.evaluate(apiKey => window.electronAPI.app.saveConfig({
    sentryEnabled: false, aiProviders: { smoke: { enabled: false, apiKey } },
  }), fixture)
  assert.equal(saved.success, true)
  const raw = await readFile(join(profile, 'app-config.json'), 'utf8')
  assert.equal(raw.includes(fixture), false)
  const stored = JSON.parse(raw).aiProviders.smoke.apiKey
  assert.ok(stored.startsWith('osvault:v1:'))
  const display = await page.evaluate(() => window.electronAPI.app.getConfig())
  assert.equal(display.data.aiProviders.smoke.apiKey, '***')
  await application.close()
  application = undefined
  const reopened = await launch()
  const record = await reopened.evaluate(id => window.electronAPI.person.getById(id), created.data.id)
  assert.equal(record.data.name, 'Windows fixture')
  // The packaged Electron process, Chromium profile and Windows user are real.
  // Only decrypt the disposable fixture written above; never load developer data.
  const matched = await application.evaluate(({ safeStorage }, { value, expected }) =>
    safeStorage.isEncryptionAvailable() &&
      safeStorage.decryptString(Buffer.from(value.slice('osvault:v1:'.length), 'base64')) === expected,
    { value: stored, expected: fixture })
  assert.equal(matched, true)
  console.log('PASS: packaged Windows UI, preload IPC, persistent SQLite and OS vault across restart')
} finally {
  try { if (application) await application.close() }
  finally { await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }) }
}
