/** Crash reporting and anonymous usage statistics are separate choices. */
export function hasCrashConsent(config: unknown): boolean {
  return typeof config === 'object' && config !== null && !Array.isArray(config) &&
    Object.prototype.hasOwnProperty.call(config, 'sentryEnabled') &&
    (config as { sentryEnabled?: unknown }).sentryEnabled === true
}

/** Renderer startup must keep working with a missing bridge, rejected IPC or no DSN. */
export async function mayStartReporter(
  dsn: string,
  read: () => Promise<{ success: boolean; data?: unknown }>,
): Promise<boolean> {
  if (!dsn) return false
  try {
    const result = await read()
    return result.success === true && hasCrashConsent(result.data)
  } catch {
    return false
  }
}
