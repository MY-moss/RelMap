import { ipcMain, app } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import type { Result } from '../../src/shared/types'
import { sealApiKey, openApiKey, assertStorableApiKey } from './byok-vault'
import { writePrivateFile } from './private-file'
import { logger, logIpcError } from '../logger'

const CONFIG_FILE = path.join(app.getPath('userData'), 'app-config.json')

// AUDIT-P2-001: PIN 验证频率限制，防止暴力破解
const PIN_FAIL_LIMIT = 5
const PIN_LOCKOUT_MS = 30000
let pinFailCount = 0
let pinLockoutUntil = 0

const MASKED_KEY = '***'

export interface AppConfig {
  pinHash?: string
  pinSalt?: string
  aiProviders?: Record<string, { apiKey?: string; baseUrl?: string; model?: string; enabled?: boolean }>
  telemetryConsentGiven?: boolean
  sentryEnabled?: boolean
  darkMode?: boolean
  colorTheme?: string
  glassMode?: 'none' | 'frosted' | 'translucent'
  dashboard?: {
    widgets: Array<{ type: string; visible: boolean; order: number }>
  }
}

function loadConfig(): AppConfig {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error()
    return parsed as AppConfig
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    // Do not log parser errors that can contain a fragment of sensitive config.
    throw new Error('配置文件无法读取；原文件未更改。')
  }
}

function saveConfig(config: AppConfig): void {
  for (const provider of Object.values(config.aiProviders ?? {})) {
    if (provider.apiKey) assertStorableApiKey(provider.apiKey)
  }
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true })
  writePrivateFile(CONFIG_FILE, JSON.stringify(config, null, 2))
}

function publicConfig(config: AppConfig) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { pinHash: _ph, pinSalt: _ps, aiProviders, ...rest } = config
  const masked = aiProviders && Object.fromEntries(Object.entries(aiProviders).map(
    ([id, provider]) => [id, { ...provider, apiKey: provider.apiKey ? MASKED_KEY : undefined }],
  ))
  return { ...rest, aiProviders: masked }
}

function hashPassword(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex')
}

export function registerAppConfigIPC(): void {
  ipcMain.handle('app:hasPin', async (): Promise<Result<boolean>> => {
    try {
      const config = await loadConfig()
      return { success: true, data: !!config.pinHash }
    } catch (e) {
      logger.error({ err: e, ipc: 'app:hasPin' }, 'IPC handler error')
      return { success: false, error: (e as Error).message }
    }
  })

  ipcMain.handle('app:getStartupConfig', async (): Promise<Result<{ hasPin: boolean; config: Record<string, unknown> }>> => {
    try {
      const config = loadConfig()
      return { success: true, data: { hasPin: !!config.pinHash, config: publicConfig(config) } }
    } catch (e) {
      logIpcError('app:getStartupConfig', e)
      return { success: false, error: (e as Error).message }
    }
  })

  ipcMain.handle('app:setPin', async (_event, pin: string): Promise<Result<void>> => {
    try {
      if (pin && pin.length < 4) {
        return { success: false, error: 'PIN码至少4位' }
      }
      if (pin && pin.length > 128) {
        return { success: false, error: 'PIN码不能超过128位' }
      }
      const config = await loadConfig()
      if (pin) {
        const salt = crypto.randomBytes(16).toString('hex')
        config.pinHash = hashPassword(pin, salt)
        config.pinSalt = salt
      } else {
        delete config.pinHash
        delete config.pinSalt
      }
      await saveConfig(config)
      return { success: true, data: undefined }
    } catch (e) {
      logger.error({ err: e, ipc: 'app:setPin' }, 'IPC handler error')
      return { success: false, error: (e as Error).message }
    }
  })

  ipcMain.handle('app:verifyPin', async (_event, pin: string): Promise<Result<boolean>> => {
    try {
      const config = await loadConfig()

      // 频率限制：检查是否处于锁定期（必须在 PIN 校验前执行）
      const now = Date.now()
      if (now < pinLockoutUntil) {
        const remaining = Math.ceil((pinLockoutUntil - now) / 1000)
        return { success: false, error: `PIN 输入已锁定，请在 ${remaining} 秒后重试` }
      }

      if (!config.pinHash || !config.pinSalt) {
        return { success: true, data: false }
      }

      // Constant-time comparison to prevent timing attacks
      const hash = hashPassword(pin, config.pinSalt)
      const expected = config.pinHash
      if (hash.length !== expected.length) {
        pinFailCount++
        if (pinFailCount >= PIN_FAIL_LIMIT) {
          pinLockoutUntil = now + PIN_LOCKOUT_MS * Math.pow(2, Math.floor(pinFailCount / PIN_FAIL_LIMIT) - 1)
          pinFailCount = 0
        }
        return { success: true, data: false }
      }
      let result = 0
      for (let i = 0; i < hash.length; i++) {
        result |= hash.charCodeAt(i) ^ expected.charCodeAt(i)
      }
      const verified = result === 0
      if (verified) {
        pinFailCount = 0
        pinLockoutUntil = 0
      } else {
        pinFailCount++
        if (pinFailCount >= PIN_FAIL_LIMIT) {
          const backoffMultiplier = Math.pow(2, Math.floor(pinFailCount / PIN_FAIL_LIMIT) - 1)
          pinLockoutUntil = now + PIN_LOCKOUT_MS * backoffMultiplier
          pinFailCount = 0
        }
      }
      return { success: true, data: verified }
    } catch (e) {
      logger.error({ err: e, ipc: 'app:verifyPin' }, 'IPC handler error')
      return { success: false, error: (e as Error).message }
    }
  })

  ipcMain.handle('app:getConfig', async (): Promise<Result<AppConfig>> => {
    try {
      const config = await loadConfig()
      return { success: true, data: publicConfig(config) }
    } catch (e) {
      logger.error({ err: e, ipc: 'app:getConfig' }, 'IPC handler error')
      return { success: false, error: (e as Error).message }
    }
  })

  ipcMain.handle('app:getApiKey', async (_event, providerId: string): Promise<Result<string | null>> => {
    try {
      const config = await loadConfig()
      const provider = config.aiProviders?.[providerId]
      if (!provider?.apiKey || !provider.enabled) {
        return { success: true, data: null }
      }
      return { success: true, data: openApiKey(provider.apiKey) }
    } catch (e) {
      logger.error({ err: e, ipc: 'app:getApiKey' }, 'IPC handler error')
      return { success: false, error: (e as Error).message }
    }
  })

  ipcMain.handle('app:saveApiKey', async (_event, providerId: string, apiKey: string): Promise<Result<void>> => {
    try {
      const config = await loadConfig()
      if (!config.aiProviders) {
        config.aiProviders = {}
      }
      if (!config.aiProviders[providerId]) {
        config.aiProviders[providerId] = { enabled: true }
      }
      config.aiProviders[providerId].apiKey = apiKey ? sealApiKey(apiKey) : undefined
      await saveConfig(config)
      return { success: true, data: undefined }
    } catch (e) {
      logger.error({ err: e, ipc: 'app:saveApiKey' }, 'IPC handler error')
      return { success: false, error: (e as Error).message }
    }
  })

  ipcMain.handle('app:saveConfig', async (_event, partial: Partial<AppConfig>): Promise<Result<void>> => {
    try {
      const config = await loadConfig()
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { pinHash: _ph, pinSalt: _ps, ...safePartial } = partial
      if (safePartial.aiProviders) {
        // Inputs are either a UI placeholder, a new user-supplied key, or an
        // explicit clear. Never decrypt/re-encrypt existing keys speculatively.
        const previous = config.aiProviders ?? {}
        safePartial.aiProviders = Object.fromEntries(Object.entries(safePartial.aiProviders).map(
          ([id, provider]) => {
            const input = provider.apiKey
            const apiKey = input === undefined || input === MASKED_KEY ? previous[id]?.apiKey : input ? sealApiKey(input) : undefined
            return [id, { ...provider, apiKey }]
          },
        ))
      }
      await saveConfig({ ...config, ...safePartial })
      return { success: true, data: undefined }
    } catch (e) {
      logger.error({ err: e, ipc: 'app:saveConfig' }, 'IPC handler error')
      return { success: false, error: (e as Error).message }
    }
  })
}



