export function isMacPlatform(platformHint?: string): boolean {
  if (typeof platformHint === 'string') {
    return /mac|darwin/i.test(platformHint)
  }
  const nav = (
    globalThis as { navigator?: { platform?: string; userAgent?: string } }
  ).navigator
  if (nav) {
    return /mac/i.test(nav.platform || nav.userAgent || '')
  }
  if (typeof process !== 'undefined' && typeof process.platform === 'string') {
    return process.platform === 'darwin'
  }
  return false
}

export function getModifierKeyLabel(platformHint?: string): 'Cmd' | 'Ctrl' {
  return isMacPlatform(platformHint) ? 'Cmd' : 'Ctrl'
}
