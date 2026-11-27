import type { HwDesktopApi } from '@shared/types'

declare global {
  interface Window {
    hwApi: HwDesktopApi & {
      getPathForFile: (file: File) => string
    }
  }
}

export {}
