import { app, safeStorage } from 'electron'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import fs from 'node:fs'
import { requireCredentialBackend } from './credential-backend'
import { logger } from '../logger'

interface StoredCredential {
  pluginId: string
  provider: string
  accessToken: string
  refreshToken?: string
  expiryDate?: string
  scope: string
  clientId?: string
  clientSecret?: string
  createdAt: string
}

const CREDENTIALS_FILE = 'oauth-credentials.enc'

function getStoragePath(): string {
  return path.join(app.getPath('userData'), CREDENTIALS_FILE)
}

export function assertCredentialStorageAvailable(): void {
  requireCredentialBackend(process.platform, safeStorage)
}

function loadAll(): Record<string, StoredCredential> {
  let encoded: string
  try {
    encoded = fs.readFileSync(getStoragePath(), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    throw error
  }
  assertCredentialStorageAvailable()
  try {
    // Old keyring-encrypted files use the same encoding. Never interpret vault bytes as plaintext.
    const value: unknown = JSON.parse(safeStorage.decryptString(Buffer.from(encoded, 'base64')))
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error()
    return value as Record<string, StoredCredential>
  } catch {
    throw new Error('无法读取原有 OAuth 凭据；文件未改动。请检查钥匙串或按安全指南重新授权。')
  }
}

function saveAll(data: Record<string, StoredCredential>): void {
  assertCredentialStorageAvailable()
  const encrypted = safeStorage.encryptString(JSON.stringify(data)).toString('base64')
  const file = getStoragePath()
  const temp = file + '.' + randomUUID() + '.tmp'
  const fd = fs.openSync(temp, 'wx', 0o600)
  try {
    try {
      fs.writeFileSync(fd, encrypted, 'utf8')
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    fs.renameSync(temp, file)
  } finally {
    fs.rmSync(temp, { force: true })
  }
}

export function getCredentials(pluginId: string, provider: string): StoredCredential | null {
  const all = loadAll()
  const key = `${pluginId}:${provider}`
  return all[key] || null
}

export function saveCredentials(pluginId: string, provider: string, cred: Omit<StoredCredential, 'pluginId' | 'provider' | 'createdAt'>): void {
  const all = loadAll()
  const key = `${pluginId}:${provider}`
  all[key] = {
    pluginId,
    provider,
    ...cred,
    createdAt: new Date().toISOString(),
  }
  saveAll(all)
  logger.info(`[Credentials] Saved credentials for ${pluginId}:${provider}`)
}

export function deleteCredentials(pluginId: string, provider: string): void {
  const all = loadAll()
  const key = `${pluginId}:${provider}`
  if (!Object.prototype.hasOwnProperty.call(all, key)) return
  delete all[key]
  saveAll(all)
  logger.info(`[Credentials] Deleted credentials for ${pluginId}:${provider}`)
}

export function hasCredentials(pluginId: string, provider: string): boolean {
  return getCredentials(pluginId, provider) !== null
}
