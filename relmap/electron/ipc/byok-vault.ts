import { app, safeStorage } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createDecipheriv } from 'node:crypto'
import { requireCredentialBackend } from './credential-backend'

const prefix = 'osvault:v1:'
const unavailable = '无法解锁 AI 密钥。请检查系统钥匙串；旧版未受系统钥匙串保护的密钥需在服务商轮换后重新输入。'

export function sealApiKey(value: string): string {
  requireCredentialBackend(process.platform, safeStorage)
  return prefix + safeStorage.encryptString(value).toString('base64')
}

export function openApiKey(stored: string): string {
  requireCredentialBackend(process.platform, safeStorage)
  try {
    if (stored.startsWith(prefix)) {
      const data = Buffer.from(stored.slice(prefix.length), 'base64')
      if (!data.length) throw new Error()
      return safeStorage.decryptString(data)
    }

    // Read-only compatibility with the old OS-wrapped, random master key.
    // Never create or replace a legacy key, derive one from the installation,
    // or pass an unreadable string to a provider as a bearer token.
    if (!/^(?:[0-9a-f]{2}){33,}$/i.test(stored)) throw new Error()
    const wrapped = readFileSync(join(app.getPath('userData'), '.master-key.enc'))
    const key = Buffer.from(safeStorage.decryptString(wrapped), 'base64')
    if (key.length !== 32) throw new Error()
    const data = Buffer.from(stored, 'hex')
    const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 16))
    cipher.setAuthTag(data.subarray(16, 32))
    return Buffer.concat([cipher.update(data.subarray(32)), cipher.final()]).toString('utf8')
  } catch {
    throw new Error(unavailable)
  }
}

// Refuse to copy old unprotected or unreadable key strings into a new config file.
// Legacy records are accepted only if the actual OS-wrapped key can open them.
export function assertStorableApiKey(stored: string): void {
  if (stored.startsWith(prefix) && /^[A-Za-z0-9+/]+={0,2}$/.test(stored.slice(prefix.length))) return
  openApiKey(stored)
}
