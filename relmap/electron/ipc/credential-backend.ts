type VaultStatus = {
  isEncryptionAvailable(): boolean
  getSelectedStorageBackend?(): string
}

const linuxKeyrings = new Set(['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6'])

/** On Linux, basic_text can report encryption as available without a user keyring. */
export function requireCredentialBackend(platform: string, vault: VaultStatus): void {
  if (!vault.isEncryptionAvailable() ||
      (platform === 'linux' && !linuxKeyrings.has(vault.getSelectedStorageBackend?.() ?? ''))) {
    throw new Error('无法访问系统钥匙串，已停止读写 OAuth 凭据。请解锁或配置系统钥匙串后重试。')
  }
}
