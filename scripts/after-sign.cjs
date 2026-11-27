/**
 * Windows Code Signing status hook for electron-builder.
 * Supports standard electron-builder environment variables:
 *   - WIN_CSC_LINK / CSC_LINK (path or base64 PFX certificate)
 *   - WIN_CSC_KEY_PASSWORD / CSC_KEY_PASSWORD
 * Defaults cleanly to unsigned local builds when no certificate is configured.
 */
exports.default = async function afterSign(context) {
  const hasCert = Boolean(process.env.WIN_CSC_LINK || process.env.CSC_LINK)
  if (hasCert) {
    console.log(`[CodeSign] Signed ${context.electronPlatformName} build in ${context.appOutDir}`)
  } else {
    console.log(
      `[CodeSign] No WIN_CSC_LINK/CSC_LINK set — packaged clean unsigned local build in ${context.appOutDir}`
    )
  }
}
