import { describe, expect, it, vi } from 'vitest'
import { hasCrashConsent, mayStartReporter } from '../../src/shared/sentry-consent'

describe('crash reporting opt-in', () => {
  it.each([undefined, null, {}, [], true, { telemetryConsentGiven: true },
    { sentryEnabled: 'true' }, { sentryEnabled: 1 }, { sentryEnabled: false },
    Object.create({ sentryEnabled: true })])('defaults to off for %j', config => {
    expect(hasCrashConsent(config)).toBe(false)
  })
  it('permits explicit, separately persisted consent', async () => {
    const read = async () => ({ success: true, data: { sentryEnabled: true } })
    expect(await mayStartReporter('test-dsn', read)).toBe(true)
  })
  it('does not consult the bridge without a DSN', async () => {
    const read = vi.fn()
    expect(await mayStartReporter('', read)).toBe(false)
    expect(read).not.toHaveBeenCalled()
  })
  it('rejects unsuccessful and failed config reads', async () => {
    expect(await mayStartReporter('test-dsn', async () => ({ success: false, data: { sentryEnabled: true } }))).toBe(false)
    expect(await mayStartReporter('test-dsn', async () => { throw Error('offline') })).toBe(false)
  })
})

it('requires a boolean success flag from the renderer bridge', async () => {
  const malformed = { success: 'yes', data: { sentryEnabled: true } }
  expect(await mayStartReporter('fixture', async () => malformed as unknown as { success: boolean })).toBe(false)
  expect(hasCrashConsent(Object.assign([], { sentryEnabled: true }))).toBe(false)
})
